import type {LocalEngine,VideoInspection} from './local-video-analysis';
import {highQualityBitrate} from './local-video-analysis';
import {decideVideoConversion} from './quality-policy';
import type {Destination} from './quality-policy';

/**
 * Foreground, device-local browser transcoding with progressive disk writes.
 * Output is LOSSY: canvas decoding cannot preserve HDR/10-bit/color metadata.
 * Does not use fetch, R2, D1, the File API upload, service workers, or remote storage.
 */
type Writer={write(data:Blob):Promise<void>;close():Promise<void>;abort():Promise<void>};
type LocalHandle={createWritable():Promise<Writer>;getFile():Promise<File>};
type SavePickerWindow=Window & {showSaveFilePicker?: (opts:{
  suggestedName:string;
  types:{description:string;accept:Record<string,string[]>}[];
})=>Promise<LocalHandle>};
export type ConversionOptions={
  engine:LocalEngine;
  fps:number;
  destination:Destination;
  inspection:VideoInspection;
  onProgress:(percent:number)=>void;
  signal?:AbortSignal;
};
export type ConversionResult={
  output:File;
  originalBytes:number;
  convertedBytes:number;
  engine:LocalEngine;
  savedToDisk:boolean;
};
const MAX_MEMORY_OUTPUT=256*1024*1024;
const ONE_GIB=1024**3;
function createFileName(file:File,extension:string):string{
  const stem=file.name.replace(/\.[^.]+$/,'').slice(0,90).replace(/[\/\\:*?"<>|]/g,'-');
  return (stem||'video')+'-convertido.'+extension;
}
function cancelled(signal?:AbortSignal):boolean{return signal?.aborted===true;}
function metadataReady(video:HTMLVideoElement,signal?:AbortSignal):Promise<void>{
  if(video.readyState>=2)return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>done(new Error('No se pudo abrir el video para convertirlo.')),35000);
    const ready=()=>done();
    const fail=()=>done(new Error('El dispositivo no puede decodificar el video original.'));
    const abort=()=>done(new Error('Conversión cancelada.'));
    const done=(error?:Error)=>{
      clearTimeout(timer);
      video.removeEventListener('loadeddata',ready);
      video.removeEventListener('error',fail);
      signal?.removeEventListener('abort',abort);
      if(error)reject(error);else resolve();
    };
    video.addEventListener('loadeddata',ready,{once:true});
    video.addEventListener('error',fail,{once:true});
    signal?.addEventListener('abort',abort,{once:true});
    if(cancelled(signal))abort();
  });
}
export function hasProgressiveLocalSave():boolean{
  return typeof (window as SavePickerWindow).showSaveFilePicker==='function';
}
export async function convertLocalVideo(source:File,options:ConversionOptions):Promise<ConversionResult>{
  const {engine,inspection,fps,destination,onProgress,signal}=options;
  const decision=decideVideoConversion(inspection,destination,engine,fps);
  if(decision.status!=='manual')throw new Error(decision.detail);
  if(cancelled(signal))throw new Error('Conversión cancelada.');
  if(typeof MediaRecorder==='undefined'||!MediaRecorder.isTypeSupported(engine.mime)||
     typeof HTMLCanvasElement.prototype.captureStream!=='function'||
     typeof AudioContext==='undefined')
    throw new Error('Este navegador no soporta el motor elegido con audio. Prueba otra opción.');
  if(!source.size||!Number.isFinite(inspection.duration)||inspection.duration<=0)
    throw new Error('El archivo no tiene los datos necesarios para convertirlo.');
  if(inspection.width>4096||inspection.height>4096)
    throw new Error('El motor web no es seguro para esta resolución; se necesita codificación nativa.');
  if(!hasProgressiveLocalSave()&&source.size>=ONE_GIB)
    throw new Error('Este dispositivo no ofrece guardado progresivo de video grande. Para archivos de 1 GB o más se necesita un motor nativo.');
  // Trigger the system save picker immediately within the real button action.
  // When absent, retain only a strictly bounded small output in memory.
  const picker=(window as SavePickerWindow).showSaveFilePicker;
  const fileName=createFileName(source,engine.extension);
  let handle:LocalHandle|null=null;
  if(picker){
    try{
      handle=await picker.call(window,{
        suggestedName:fileName,
        types:[{description:engine.extension==='mp4'?'Video MP4':'Video WebM',
          accept:{[engine.extension==='mp4'?'video/mp4':'video/webm']:['.'+engine.extension]}}],
      });
    }catch(error){
      if(error instanceof Error&&error.name==='AbortError')
        throw new Error('No se seleccionó dónde guardar el video.');
      throw error;
    }
  }
  if(cancelled(signal))throw new Error('Conversión cancelada.');
  const outputUrl=URL.createObjectURL(source);
  const video=document.createElement('video');
  video.src=outputUrl;
  video.preload='auto';
  video.muted=true;
  video.playsInline=true;
  video.setAttribute('playsinline','');
  video.style.cssText='position:fixed;left:-20px;top:-20px;width:1px;height:1px;opacity:0;pointer-events:none;';
  document.body.appendChild(video);
  let audio:AudioContext|undefined;
  let recorder:MediaRecorder|undefined;
  let stream:MediaStream|undefined;
  let writer:Writer|undefined;
  let frame=0;
  let finalised=false;
  let fatal:Error|null=null;
  let stopRequested=false;
  let totalBytes=0;
  let writing:Promise<void>=Promise.resolve();
  const parts:Blob[]=[];
  try{
    if(handle)writer=await handle.createWritable();
    await metadataReady(video,signal);
    const {targetWidth:width,targetHeight:height}=decision;
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d',{alpha:false});
    if(!ctx)throw new Error('El dispositivo no permite procesar esta resolución.');
    audio=new AudioContext();
    await audio.resume();
    if(audio.state!=='running')throw new Error('Activa el audio del navegador para poder convertir con sonido.');
    const sourceNode=audio.createMediaElementSource(video);
    const audioDestination=audio.createMediaStreamDestination();
    sourceNode.connect(audioDestination);
    stream=canvas.captureStream(fps);
    for(const track of audioDestination.stream.getAudioTracks())stream.addTrack(track);
    const sourceBitrate=inspection.sourceBitrate;
    const highQuality=highQualityBitrate(width,height,fps);
    // Conservative target. Fixed bitrates are not proof of perceptual equivalence.
    const targetBitrate=Math.min(highQuality,Math.max(3_000_000,sourceBitrate*0.88));
    recorder=new MediaRecorder(stream,{
      mimeType:engine.mime,
      videoBitsPerSecond:Math.round(targetBitrate),
      audioBitsPerSecond:192_000,
    });
    const currentRecorder=recorder;
    const complete=new Promise<void>((resolve,reject)=>{
      const stop=()=>{
        if(stopRequested||currentRecorder.state==='inactive')return;
        stopRequested=true;currentRecorder.stop();
      };
      const abort=()=>{fatal=new Error('Conversión cancelada.');video.pause();stop();};
      signal?.addEventListener('abort',abort,{once:true});
      video.addEventListener('ended',stop,{once:true});
      video.addEventListener('error',()=>{
        fatal=new Error('El video original dejó de reproducirse; no se guardó una salida incompleta.');
        stop();
      },{once:true});
      currentRecorder.ondataavailable=event=>{
        if(!event.data.size)return;
        writing=writing.then(async()=>{
          if(fatal)return;
          totalBytes+=event.data.size;
          if(writer)await writer.write(event.data);
          else{
            if(totalBytes>MAX_MEMORY_OUTPUT)
              throw new Error('El video convertido supera la memoria segura del navegador. Usa Android con guardado directo o una app nativa.');
            parts.push(event.data);
          }
        }).catch(error=>{
          fatal=error instanceof Error?error:new Error('No se pudo escribir el video en el teléfono.');
          stop();
        });
      };
      currentRecorder.onerror=()=>{
        fatal=new Error('Falló el codificador de video del dispositivo.');
        stop();
      };
      currentRecorder.onstop=()=>{
        signal?.removeEventListener('abort',abort);
        void writing.then(()=>{
          if(fatal)reject(fatal);else resolve();
        },error=>reject(error));
      };
    });
    const paint=()=>{
      if(!video.paused&&!video.ended&&video.readyState>=2){
        try{ctx.drawImage(video,0,0,width,height);}catch{/* transient frame */}
      }
      if(video.duration>0)
        onProgress(Math.min(99,Math.round(video.currentTime/video.duration*100)));
      if(!video.ended&&currentRecorder.state==='recording'&&!cancelled(signal))
        frame=requestAnimationFrame(paint);
    };
    currentRecorder.start(1000);
    try{
      await video.play();
      frame=requestAnimationFrame(paint);
    }catch{
      if(currentRecorder.state!=='inactive')currentRecorder.stop();
      throw new Error('El navegador no pudo reproducir el original para convertirlo.');
    }
    await complete;
    if(cancelled(signal))throw new Error('Conversión cancelada.');
    let result:File;
    if(writer&&handle){
      await writer.close();finalised=true;
      result=await handle.getFile();
    }else{
      const blob=new Blob(parts,{type:engine.extension==='mp4'?'video/mp4':'video/webm'});
      if(!blob.size)throw new Error('El codificador devolvió un archivo vacío.');
      result=new File([blob],fileName,{type:blob.type});
      finalised=true;
      // Browser download fallback: never persist to an application's private cloud.
      const local=URL.createObjectURL(result);
      const link=document.createElement('a');
      link.href=local;link.download=fileName;link.rel='noopener';
      document.body.appendChild(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(local),60000);
    }
    if(!result.size)throw new Error('El archivo resultante está vacío.');
    onProgress(100);
    return {output:result,originalBytes:source.size,convertedBytes:result.size,
      engine,savedToDisk:Boolean(handle)};
  }finally{
    cancelAnimationFrame(frame);
    video.pause();
    video.removeAttribute('src');video.load();video.remove();
    URL.revokeObjectURL(outputUrl);
    if(recorder&&recorder.state!=='inactive')recorder.stop();
    stream?.getTracks().forEach(track=>track.stop());
    if(audio)await audio.close().catch(()=>{});
    if(writer&&!finalised)await writer.abort().catch(()=>{});
  }
}
