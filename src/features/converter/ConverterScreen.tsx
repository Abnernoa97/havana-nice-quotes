import {useEffect,useMemo,useRef,useState} from 'react';
import type {ChangeEvent} from 'react';
import {AlertTriangle,CheckCircle2,Film,HardDriveDownload,LoaderCircle,ShieldCheck,X} from 'lucide-react';
import {
  formatBytes,inspectLocalVideo,recommendedEngine,supportedEngines,
  videoRecommendation,
} from './local-video-analysis';
import type {EngineId,VideoInspection} from './local-video-analysis';
import {convertLocalVideo,hasProgressiveLocalSave} from './local-video-convert';
import type {ConversionResult} from './local-video-convert';
import './converter.css';

function formatDuration(seconds:number):string{
  const total=Math.floor(seconds);
  return Math.floor(total/3600).toString().padStart(2,'0')+':'+
    Math.floor(total%3600/60).toString().padStart(2,'0')+':'+
    (total%60).toString().padStart(2,'0');
}
export default function ConverterScreen(){
  const [source,setSource]=useState<File|null>(null);
  const [info,setInfo]=useState<VideoInspection|null>(null);
  const [analyzing,setAnalyzing]=useState(false);
  const [engineChoice,setEngineChoice]=useState<'auto'|EngineId>('auto');
  const [fps,setFps]=useState<30|60>(30);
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
  const suggested=annotated?recommendedEngine(engines,annotated):null;
  const chosen=engineChoice==='auto'?
    (engines.find(e=>e.id===suggested)??null):
    (engines.find(e=>e.id===engineChoice)??null);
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
    if(!file)return;
    if(running.current)return;
    const id=++inspectionId.current;
    setSource(file);setInfo(null);setOutput(null);
    setEngineChoice('auto');setFps(30);setError('');
    setShowOutput(true);setAnalyzing(true);
    try{
      const next=await inspectLocalVideo(file);
      if(inspectionId.current===id)setInfo(next);
    }catch(cause){
      if(inspectionId.current===id)
        setError(cause instanceof Error?cause.message:'No se pudo analizar el video.');
    }finally{
      if(inspectionId.current===id)setAnalyzing(false);
    }
  };
  const start=async()=>{
    if(!source||!annotated||!chosen||running.current)return;
    const controller=new AbortController();
    running.current=controller;
    setProgress(0);setOutput(null);setError('');
    try{
      const converted=await convertLocalVideo(source,{
        engine:chosen,inspection:annotated,fps,signal:controller.signal,onProgress:setProgress,
      });
      if(!controller.signal.aborted)setOutput(converted);
    }catch(cause){
      setError(cause instanceof Error?cause.message:'Falló la conversión local.');
    }finally{
      running.current=null;setProgress(null);
    }
  };
  const cannotWriteLarge=Boolean(source&&source.size>=1024**3&&!progressive);
  return <main className="page hn-local-converter">
    <div className="hn-converter-heading">
      <span className="eyebrow">HAVANA NICE · HERRAMIENTAS LOCALES</span>
      <h1>Convertidor</h1>
      <p>Analiza y comprime un video en tu propio dispositivo. Independiente de las cotizaciones.</p>
    </div>
    <div className="hn-converter-private"><ShieldCheck size={18}/>
      <span>100 % local. El video nunca se sube a R2, Cloudflare ni a una biblioteca.</span>
    </div>
    <label className={'hn-converter-pick'+(progress!==null?' disabled':'')}>
      <Film size={22}/>
      <span>{source?'Seleccionar otro video':'Seleccionar video del teléfono'}</span>
      <input type="file" accept="video/*,.mov,.m4v,.mkv,.mp4,.webm"
        disabled={progress!==null} onChange={event=>void pick(event)}/>
    </label>
    {analyzing&&<p role="status" className="hn-converter-state"><LoaderCircle size={16}/> Analizando metadatos del archivo local…</p>}
    {info&&source&&<section className="hn-converter-panel" aria-label="Análisis del archivo">
      <div className="hn-converter-row">
        <strong>Video seleccionado</strong>
        <span>{formatBytes(info.bytes)}</span>
      </div>
      <p className="hn-converter-file">{info.name}</p>
      <div className="hn-converter-specs">
        <div><small>Resolución</small><strong>{info.width} × {info.height}</strong></div>
        <div><small>Duración</small><strong>{formatDuration(info.duration)}</strong></div>
        <div><small>Bitrate estimado</small><strong>{(info.sourceBitrate/1e6).toFixed(1)} Mbps</strong></div>
        <div><small>Guardado progresivo</small><strong>{progressive?'Disponible':'No disponible'}</strong></div>
      </div>
      <div className="hn-converter-advice">
        <strong>{recommendation?.worthwhile?'Tiene potencial para reducir el peso':'Mejor conservar el archivo original'}</strong>
        <p>{recommendation?.worthwhile?
          'Puede intentarse una reducción con un bitrate conservador, pero hay que inspeccionar la salida antes de sustituir cualquier copia.':
          'El original ya tiene una tasa de datos relativamente contenida. Volver a codificarlo podría aumentar el peso o reducir su calidad.'}</p>
      </div>
      {cannotWriteLarge&&<div className="hn-converter-warning" role="alert">
        <AlertTriangle size={18}/>
        <span>Este navegador no puede guardar progresivamente archivos grandes. Para este video de {formatBytes(source.size)}, utiliza un dispositivo con acceso a escritura progresiva o un convertidor nativo. No se arriesgará el archivo.</span>
      </div>}
      <div className="hn-converter-warning">
        <AlertTriangle size={18}/>
        <span>{info.warning} La frecuencia de cuadros original tampoco puede detectarse con certeza.</span>
      </div>
      <div className="hn-converter-tools">
        <h2>Motor de conversión</h2>
        <p>Opciones que este navegador permite utilizar realmente, sin descargar archivos ni servidores de terceros.</p>
        <div className="hn-converter-engines">
          <label className={'hn-converter-engine'+(engineChoice==='auto'?' selected':'')}>
            <input type="radio" name="hn-converter-engine" value="auto"
              checked={engineChoice==='auto'} onChange={()=>setEngineChoice('auto')}/>
            <span><strong>Automático</strong><small>{suggested?
              'Sugerido: '+(engines.find(e=>e.id===suggested)?.label??suggested):
              'No se recomienda recodificar este archivo'}</small></span>
          </label>
          {engines.map(engine=><label key={engine.id}
            className={'hn-converter-engine'+(engineChoice===engine.id?' selected':'')}>
            <input type="radio" name="hn-converter-engine" value={engine.id}
              checked={engineChoice===engine.id} onChange={()=>setEngineChoice(engine.id)}/>
            <span><strong>{engine.label}</strong><small>{engine.compatibility}</small></span>
          </label>)}
        </div>
        {!engines.length&&<p className="hn-converter-warning">El dispositivo no ofrece un codificador local de audio y video compatible.</p>}
        <label className="hn-converter-fps">
          <span>Fotogramas de salida (selecciona los del original)</span>
          <select value={fps} onChange={event=>setFps(Number(event.target.value)===60?60:30)}
            disabled={progress!==null}>
            <option value={30}>30 fps</option>
            <option value={60}>60 fps</option>
          </select>
        </label>
        <p className="hn-converter-caution">Para 10 bits, HDR, Dolby Vision, cámara lenta de alta frecuencia, material LOG o entregables maestros, este motor web NO puede garantizar conservación profesional. Para esos archivos se requiere una ruta nativa de fidelidad validada.</p>
        {chosen&&<p className="hn-converter-bitrate">Objetivo conservador de referencia: {(recommendation!.highQualityBitrate/1e6).toFixed(1)} Mbps. El codificador del teléfono puede ignorar el bitrate solicitado.</p>}
      </div>
      {progress!==null?<div className="hn-converter-working" role="status">
        <div className="hn-converter-row"><strong>Convirtiendo en el dispositivo</strong><strong>{progress}%</strong></div>
        <progress value={progress} max={100}/>
        <p>Mantén esta pantalla abierta. La conversión puede tardar tanto como el video o más; no se está subiendo a Internet.</p>
        <button className="btn outline" onClick={()=>running.current?.abort()} type="button"><X size={16}/> Cancelar</button>
      </div>:<button className="btn primary hn-converter-start" onClick={()=>void start()} type="button"
        disabled={!chosen||cannotWriteLarge||analyzing}>
        <HardDriveDownload size={18}/> Convertir y guardar en el teléfono
      </button>}
      {output&&<div className="hn-converter-result" role="status">
        <div className="hn-converter-row"><strong><CheckCircle2 size={18}/> Archivo generado</strong>
          <strong>{formatBytes(output.convertedBytes)}</strong></div>
        <p>{output.savedToDisk?'Guardado en la ubicación que seleccionaste.':'La descarga local se ha iniciado.'}
          {' '}El original conserva sus {formatBytes(output.originalBytes)} y no se modificó.</p>
        <p>{output.convertedBytes<output.originalBytes?
          'Reducción de peso: '+Math.round((1-output.convertedBytes/output.originalBytes)*100)+' %.':
          'El archivo convertido no pesa menos que el original; no conviene sustituirlo.'}</p>
        <div className="hn-converter-compare">
          <div className="hn-converter-row"><strong>Comprobación visual</strong>
            <div className="hn-converter-switch">
              <button type="button" className={!showOutput?'selected':''} onClick={()=>setShowOutput(false)}>Original</button>
              <button type="button" className={showOutput?'selected':''} onClick={()=>setShowOutput(true)}>Convertido</button>
            </div>
          </div>
          {(showOutput?outputUrl:sourceUrl)&&<video key={showOutput?'converted':'original'}
            controls playsInline preload="metadata" src={showOutput?outputUrl:sourceUrl}/>}
          <small>Compara movimiento, detalle, piel, luces y sombras. La conversión no garantiza calidad idéntica.</small>
        </div>
      </div>}
    </section>}
    {error&&<p role="alert" className="hn-converter-error">{error}</p>}
  </main>;
}
