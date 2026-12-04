import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  formatBytes,highQualityBitrate,recommendedEngine,supportedEngines,videoRecommendation,
} from '../src/features/converter/local-video-analysis.ts';

const src=(path)=>readFileSync(new URL('../src/'+path,import.meta.url),'utf8');
test('Convertidor es la sexta pestaña, después de Fotos y antes de Papelera',()=>{
  const app=src('app/App.tsx');
  const pages=src('app/nav-items.ts');
  const nav=src('app/native-navigation.ts');
  const chrome=src('app/WorkspaceChrome.tsx');
  const css=src('shared/styles/index.css');
  assert.ok(pages.indexOf("id:'photos'")<pages.indexOf("id:'converter'"));
  assert.ok(pages.indexOf("id:'converter'")<pages.indexOf("id:'trash'"));
  assert.match(app,/section === 'converter' && <Suspense/);
  assert.match(app,/lazy\(\(\) => import\('\.\.\/features\/converter\/ConverterScreen'\)\)/);
  assert.match(nav,/'converter'/);
  assert.match(chrome,/section === 'converter'/);
  assert.match(css,/repeat\(6, minmax\(0,1fr\)\)/);
});
test('La recomendación es conservadora: no fuerza recompresión de originales eficientes',()=>{
  const small=videoRecommendation(500*1024*1024,1800,3840,2160,30);
  assert.equal(small.worthwhile,false);
  const huge=videoRecommendation(20*1024**3,1800,3840,2160,30);
  assert.equal(huge.worthwhile,true);
  assert.ok(highQualityBitrate(3840,2160,60)>highQualityBitrate(3840,2160,30));
  const codecs=supportedEngines(mime=>mime.includes('mp4')||mime.includes('vp9'));
  assert.equal(codecs.length,2);
  assert.equal(codecs[0].id,'mp4-h264');
  assert.equal(codecs[1].id,'webm-vp9');
  assert.equal(recommendedEngine(codecs,{...huge,width:3840,height:2160,bytes:20*1024**3,duration:1800,
    name:'test.mp4',streamingRecommended:true,warning:''}),'mp4-h264');
  assert.equal(recommendedEngine(codecs,{...small,width:3840,height:2160,bytes:500*1024*1024,duration:1800,
    name:'test.mp4',streamingRecommended:false,warning:''}),null);
  assert.match(formatBytes(10*1024**3),/10\.00 GB/);
});
test('El convertidor no usa uploads, APIs privadas, D1 o R2, y nunca toca la biblioteca de Fotos',()=>{
  const files=[
    'features/converter/ConverterScreen.tsx',
    'features/converter/local-video-analysis.ts',
    'features/converter/local-video-convert.ts',
  ];
  for(const path of files){
    const source=src(path);
    assert.doesNotMatch(source,/\bfetch\s*\(|XMLHttpRequest|sendBeacon\s*\(|\/api\/|multipart|cloudflare\.request/);
  }
  const engine=src('features/converter/local-video-convert.ts');
  assert.match(engine,/showSaveFilePicker/);
  assert.match(engine,/await writer\.write\(event\.data\)/);
  assert.match(engine,/MAX_MEMORY_OUTPUT/);
  assert.match(engine,/if\(!hasProgressiveLocalSave\(\)&&source\.size>=ONE_GIB\)/);
  assert.match(engine,/recorder=new MediaRecorder/);
  assert.match(engine,/canvas\.captureStream\(fps\)/);
  assert.match(engine,/audio\.createMediaElementSource\(video\)/);
  assert.match(engine,/signal\?\.aborted===true/);
});
