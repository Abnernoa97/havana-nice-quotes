import {useEffect,useMemo,useRef,useState} from 'react';
import type {ChangeEvent} from 'react';
import {AlertTriangle,CheckCircle2,Film,HardDriveDownload,LoaderCircle,ShieldCheck,X} from 'lucide-react';
import {
  formatBytes,inspectLocalVideo,recommendedEngine,supportedEngines,videoRecommendation,
} from './local-video-analysis';
import type {EngineId,VideoInspection} from './local-video-analysis';
import {convertLocalVideo,hasProgressiveLocalSave} from './local-video-convert';
import type {ConversionResult} from './local-video-convert';
import {decideVideoConversion,destinations} from './quality-policy';
import type {Destination} from './quality-policy';
import './converter.css';

const fpsValues=[24,25,30,50,60] as const;
type OutputFps=typeof fpsValues[number];
const codecNames:Record<string,string>={
  hvc1:'HEVC / H.265',hev1:'HEVC / H.265',
  avc1:'H.264 / AVC',avc3:'H.264 / AVC',
  av01:'AV1',vp09:'VP9',vp08:'VP8',
};
const codecLabel=(codec:string|null):string=>
  codecNames[codec??'']??(codec?'Códec '+codec:'No identificado');
function formatDuration(seconds:number):string{
  const total=Math.floor(seconds);
  return Math.floor(total/3600).toString().padStart(2,'0')+':'+
    Math.floor(total%3600/60).toString().padStart(2,'0')+':'+
    (total%60).toString().padStart(2,'0');
}
function closestFps(rate:number|null):OutputFps{
  if(rate===null)return 30;
  return fpsValues.reduce((best,current)=>
    Math.abs(current-rate)<Math.abs(best-rate)?current:best,30 as OutputFps);
}
export default function ConverterScreen(){
  const [source,setSource]=useState<File|null>(null);
  const [info,setInfo]=useState<VideoInspection|null>(null);
  const [analyzing,setAnalyzing]=useState(false);
  const [destination,setDestination]=useState<Destination>('archive');
  const [engineChoice,setEngineChoice]=useState<'auto'|EngineId>('auto');
  const [fps,setFps]=useState<OutputFps>(30);
  const [acceptQualityRisk,setAcceptQualityRisk]=useState(false);
  const [error,setError]=useState('');
  const [progress,setProgress]=useState<number|null>(null);
  const [output,setOutput]=useState<ConversionResult|null>(null);
  const [showOutput,setShowOutput]=useState(true);
  const [sourceUrl,setSourceUrl]=useState('');
  const [outputUrl,setOutputUrl]=useState('');
  const running=useRef<AbortController|null>(null);
  const inspectionId=useRef(0);
  const engines=useMemo(()=>typeof MediaRecorder==='undefined'?[]:
    supportedEngines(mime=>MediaRecorder.isTypeSupported(mime)),[]);
  const progressive=typeof window!=='undefined'&&hasProgressiveLocalSave();
  const recommendation=info?videoRecommendation(info.bytes,info.duration,info.width,info.height,fps):null;
  const annotated=info&&recommendation?{...info,...recommendation}:info;
  const suggested=annotated?(destination==='archive'||destination==='youtube'?
    recommendedEngine(engines,annotated):
    (engines.find(e=>e.id==='mp4-h264')?.id??null)):null;
  const chosen=engineChoice==='auto'?
    (engines.find(e=>e.id===suggested)??null):
    (engines.find(e=>e.id===engineChoice)??null);
  const decision=annotated?decideVideoConversion(annotated,destination,chosen,fps):null;
  const cannotWriteLarge=Boolean(source&&source.size>=1024**3&&!progressive);
  const canConvert=decision?.status==='manual'&&acceptQualityRisk&&
    Boolean(chosen)&&!cannotWriteLarge&&!analyzing;
  useEffect(()=>{
    if(!source){setSourceUrl('');return;}
    const url=URL.createObjectURL(source);setSourceUrl(url);
    return()=>URL.revokeObjectURL(url);
  },[source]);
  useEffect(()=>{
    if(!output){setOutputUrl('');return;}
    const url=URL.createObjectURL(output.output);setOutputUrl(url);
    return()=>URL.revokeObjectURL(url);
  },[output]);
  useEffect(()=>()=>{
    inspectionId.current++;
    running.current?.abort();
  },[]);
  const pick=async(event:ChangeEvent<HTMLInputElement>)=>{
    const file=event.target.files?.[0]??null;
    event.target.value='';
    if(!file||running.current)return;
    const id=++inspectionId.current;
    setSource(file);setInfo(null);setOutput(null);
    setEngineChoice('auto');setDestination('archive');setFps(30);
    setAcceptQualityRisk(false);setError('');
    setShowOutput(true);setAnalyzing(true);
    try{
      const next=await inspectLocalVideo(file);
      if(inspectionId.current===id){setInfo(next);setFps(closestFps(next.frameRate));}
    }catch(cause){
      if(inspectionId.current===id)
        setError(cause instanceof Error?cause.message:'No se pudo analizar el video.');
    }finally{
      if(inspectionId.current===id)setAnalyzing(false);
    }
  };
  const start=async()=>{
    if(!source||!annotated||!chosen||!canConvert||running.current)return;
    const controller=new AbortController();
    running.current=controller;
    setProgress(0);setOutput(null);setError('');
    try{
      const converted=await convertLocalVideo(source,{
        engine:chosen,inspection:annotated,fps,destination,
        signal:controller.signal,onProgress:setProgress,
      });
      if(!controller.signal.aborted)setOutput(converted);
    }catch(cause){
      setError(cause instanceof Error?cause.message:'Falló la conversión local.');
    }finally{
      running.current=null;setProgress(null);
    }
  };
  const chooseDestination=(next:Destination)=>{
    setDestination(next);setEngineChoice('auto');setAcceptQualityRisk(false);setOutput(null);
  };
  return <main className="page hn-local-converter">
    <div className="hn-converter-heading">
      <span className="eyebrow">HAVANA NICE · HERRAMIENTAS LOCALES</span>
      <h1>Convertidor</h1>
      <p>El objetivo es ahorrar espacio sin sacrificar tus grabaciones. Primero analizamos el archivo; después elegimos una salida compatible.</p>
    </div>
    <div className="hn-converter-private"><ShieldCheck size={18}/>
      <span>Procesamiento privado en tu dispositivo. Sin subir videos a R2, Cloudflare ni bibliotecas externas.</span>
    </div>
    <label className={'hn-converter-pick'+(progress!==null?' disabled':'')}>
      <Film size={22}/>
      <span>{source?'Seleccionar otro video':'Seleccionar video del teléfono'}</span>
      <input type="file" accept="video/*,.mov,.m4v,.mkv,.mp4,.webm"
        disabled={progress!==null} onChange={event=>void pick(event)}/>
    </label>
    {analyzing&&<p role="status" className="hn-converter-state"><LoaderCircle size={16}/> Leyendo características reales del video sin cargarlo completo…</p>}
    {info&&source&&<section className="hn-converter-panel" aria-label="Análisis del archivo">
      <div className="hn-converter-row"><strong>Archivo seleccionado</strong><span>{formatBytes(info.bytes)}</span></div>
      <p className="hn-converter-file">{info.name}</p>
      <div className="hn-converter-specs">
        <div><small>Resolución</small><strong>{info.width} × {info.height}</strong></div>
        <div><small>Duración</small><strong>{formatDuration(info.duration)}</strong></div>
        <div><small>Formato original</small><strong>{codecLabel(info.codec)}</strong></div>
        <div><small>FPS de origen</small><strong>{info.frameRate!==null?info.frameRate.toFixed(2)+(info.variableFrameRate?' · variable':''):'No verificados'}</strong></div>
        <div><small>Color / HDR</small><strong>{info.hdr==='hdr-pq'?'HDR · PQ':info.hdr==='hdr-hlg'?'HDR · HLG':
          info.hdr==='sdr'?'SDR confirmado':'Sin verificar'}</strong></div>
        <div><small>Profundidad</small><strong>{info.bitDepth?info.bitDepth+' bits':'No verificada'}</strong></div>
        <div><small>Bitrate total aproximado</small><strong>{(info.sourceBitrate/1e6).toFixed(1)} Mbps</strong></div>
        <div><small>Guardado progresivo</small><strong>{progressive?'Disponible':'No disponible'}</strong></div>
      </div>
      <div className="hn-converter-tools">
        <h2>¿Para qué usarás este video?</h2>
        <p>El máster para la nube y la versión para Instagram no tienen los mismos requisitos. Selecciona el destino; nunca modificamos el original.</p>
        <div className="hn-converter-destinations" role="group" aria-label="Destino del video">
          {destinations.map(item=><button type="button" key={item.value}
            className={destination===item.value?'selected':''}
            aria-pressed={destination===item.value}
            disabled={progress!==null}
            onClick={()=>chooseDestination(item.value)}>{item.label}</button>)}
        </div>
        <p className="hn-converter-destination-note">{destinations.find(d=>d.value===destination)?.note}</p>
      </div>
      <div className={'hn-converter-decision hn-converter-'+(decision?.status??'blocked')} role="status">
        <strong>{decision?.title}</strong>
        <p>{decision?.detail}</p>
        {decision?.changesResolution&&<small>Esta copia cambia a {decision.targetWidth} × {decision.targetHeight}. No es idéntica al máster.</small>}
      </div>
      <div className="hn-converter-warning">
        <AlertTriangle size={18}/>
        <span>{info.warning} Las redes sociales también vuelven a comprimir los videos que reciben.</span>
      </div>
      {cannotWriteLarge&&<div className="hn-converter-warning" role="alert">
        <AlertTriangle size={18}/>
        <span>No hay guardado progresivo para este archivo de {formatBytes(source.size)}; no intentaremos cargarlo entero en RAM.</span>
      </div>}
      <details className="hn-converter-advanced">
        <summary>Ver motores y configuración avanzada</summary>
        <div className="hn-converter-tools">
          <h2>Motores de conversión</h2>
          <p>Solo aparecen los codificadores que declara este navegador. La compatibilidad con 8K no queda garantizada por aparecer en esta lista.</p>
          <div className="hn-converter-engines">
            <label className={'hn-converter-engine'+(engineChoice==='auto'?' selected':'')}>
              <input type="radio" name="hn-converter-engine" checked={engineChoice==='auto'}
                disabled={progress!==null}
                onChange={()=>{setEngineChoice('auto');setAcceptQualityRisk(false);}}/>
              <span><strong>Automático</strong><small>{suggested?
                'Candidato: '+(engines.find(e=>e.id===suggested)?.label??suggested):
                'No existe un motor seguro recomendado para este máster'}</small></span>
            </label>
            {engines.map(engine=><label key={engine.id}
              className={'hn-converter-engine'+(engineChoice===engine.id?' selected':'')}>
              <input type="radio" name="hn-converter-engine"
                checked={engineChoice===engine.id} disabled={progress!==null}
                onChange={()=>{setEngineChoice(engine.id);setAcceptQualityRisk(false);}}/>
              <span><strong>{engine.label}</strong><small>{engine.compatibility}</small></span>
            </label>)}
          </div>
          <label className="hn-converter-fps">
            <span>Fotogramas de salida</span>
            <select value={fps} disabled={progress!==null}
              onChange={e=>{setFps(Number(e.target.value) as OutputFps);setAcceptQualityRisk(false);}}>
              {fpsValues.map(n=><option value={n} key={n}>{n} fps</option>)}
            </select>
          </label>
          <p className="hn-converter-caution">HEVC y AV1 requieren una ruta de exportación verificada antes de habilitarse como motores reales. Para archivos 8K, HDR o 10 bits utilizaremos una ruta nativa cuando esté implementada.</p>
        </div>
      </details>
      {decision?.status==='manual'&&<label className="hn-converter-consent">
        <input type="checkbox" checked={acceptQualityRisk}
          disabled={progress!==null} onChange={e=>setAcceptQualityRisk(e.target.checked)}/>
        <span>Entiendo que esta copia se recodifica con pérdida. Conservaré el original y compararé la calidad antes de usarla.</span>
      </label>}
      {progress!==null?<div className="hn-converter-working" role="status">
        <div className="hn-converter-row"><strong>Convirtiendo localmente</strong><strong>{progress}%</strong></div>
        <progress value={progress} max={100}/>
        <p>Mantén la pantalla abierta. Puede tardar tanto como el video o más. No se está subiendo a Internet.</p>
        <button className="btn outline" onClick={()=>running.current?.abort()} type="button"><X size={16}/> Cancelar</button>
      </div>:<button className="btn primary hn-converter-start" onClick={()=>void start()} type="button"
        disabled={!canConvert}>
        <HardDriveDownload size={18}/>{decision?.status==='blocked'?'Conversión protegida':decision?.status==='keep'?
          'Conservar original':'Convertir y guardar copia local'}
      </button>}
      {output&&<div className="hn-converter-result" role="status">
        <div className="hn-converter-row">
          <strong><CheckCircle2 size={18}/> Copia generada</strong>
          <strong>{formatBytes(output.convertedBytes)}</strong>
        </div>
        <p>{output.savedToDisk?'Guardada donde seleccionaste.':'Descarga local iniciada.'}
          {' '}El original de {formatBytes(output.originalBytes)} permanece intacto.</p>
        <p>{output.convertedBytes<output.originalBytes?
          'Reducción de peso: '+Math.round((1-output.convertedBytes/output.originalBytes)*100)+' %.':
          'La salida no pesa menos que el original; no conviene sustituirlo.'}</p>
        <div className="hn-converter-compare">
          <div className="hn-converter-row"><strong>Comparar calidad</strong>
            <div className="hn-converter-switch">
              <button type="button" className={!showOutput?'selected':''} onClick={()=>setShowOutput(false)}>Original</button>
              <button type="button" className={showOutput?'selected':''} onClick={()=>setShowOutput(true)}>Convertido</button>
            </div>
          </div>
          {(showOutput?outputUrl:sourceUrl)&&<video key={showOutput?'converted':'original'}
            controls playsInline preload="metadata" src={showOutput?outputUrl:sourceUrl}/>}
          <small>Examina movimientos, piel, luces, sombras y detalles finos. Esta prueba no certifica equivalencia visual.</small>
        </div>
      </div>}
    </section>}
    {error&&<p role="alert" className="hn-converter-error">{error}</p>}
  </main>;
}
