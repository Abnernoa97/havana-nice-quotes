import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {probeMp4} from '../src/features/converter/mp4-probe.ts';
import {decideVideoConversion} from '../src/features/converter/quality-policy.ts';
import {highQualityBitrate} from '../src/features/converter/local-video-analysis.ts';
const encode=new TextEncoder();
function join(...parts){
  const total=parts.reduce((sum,p)=>sum+p.length,0);
  const output=new Uint8Array(total);
  let offset=0;for(const p of parts){output.set(p,offset);offset+=p.length;}
  return output;
}
function uint32(n){const b=new Uint8Array(4);new DataView(b.buffer).setUint32(0,n);return b;}
function uint16(n){const b=new Uint8Array(2);new DataView(b.buffer).setUint16(0,n);return b;}
function box(name,...contents){
  const payload=join(...contents);
  return join(uint32(payload.length+8),encode.encode(name),payload);
}
function fakeMp4({codec='hvc1',fps=30,hdr=true,depth=10}={}){
  const entryBody=new Uint8Array(78);
  new DataView(entryBody.buffer).setUint16(24,4320);
  new DataView(entryBody.buffer).setUint16(26,7680);
  const hvcc=new Uint8Array(19);hvcc[17]=depth-8;
  const colr=box('colr',encode.encode('nclx'),uint16(hdr?9:1),
    uint16(hdr?16:1),uint16(hdr?9:1),new Uint8Array([0]));
  const entry=box(codec,entryBody,box('hvcC',hvcc),colr);
  const stsd=box('stsd',new Uint8Array(4),uint32(1),entry);
  const stts=box('stts',new Uint8Array(4),uint32(1),uint32(3000),uint32(Math.round(30000/fps)));
  const stbl=box('stbl',stsd,stts);
  const hdlr=box('hdlr',new Uint8Array(8),encode.encode('vide'));
  const mdhd=box('mdhd',new Uint8Array(12),uint32(30000),uint32(300000));
  const mdia=box('mdia',mdhd,hdlr,box('minf',stbl));
  return new Blob([box('ftyp',encode.encode('isom'),new Uint8Array(12)),box('moov',box('trak',mdia))]);
}
const engine={id:'mp4-h264',label:'MP4 H.264',extension:'mp4',mime:'video/mp4',compatibility:'común'};
function fixture(overrides={}){
  const bytes=989.28*1024*1024,duration=86;
  return {
    name:'samsung-8k.mp4',bytes,duration,width:4320,height:7680,
    sourceBitrate:bytes*8/duration,highQualityBitrate:120000000,worthwhile:false,
    streamingRecommended:false,warning:'',
    codec:'hvc1',frameRate:30,variableFrameRate:false,
    bitDepth:10,hdr:'hdr-pq',colorPrimaries:'BT.2020',transfer:'PQ',verified:true,
    ...overrides,
  };
}
test('MP4: analiza HEVC 10-bit, HDR PQ y FPS de atomos locales sin leer mdat',async()=>{
  const info=await probeMp4(fakeMp4());
  assert.equal(info?.codec,'hvc1');
  assert.equal(info?.bitDepth,10);
  assert.equal(info?.hdr,'hdr-pq');
  assert.equal(info?.frameRate,30);
  assert.equal(info?.width,4320);
  assert.equal(info?.height,7680);
});
test('MP4: AVC SDR y metadatos de códec desconocido no se confunden',async()=>{
  const info=await probeMp4(fakeMp4({codec:'avc1',depth:8,hdr:false,fps:30}));
  assert.equal(info?.codec,'avc1');
  assert.equal(info?.hdr,'sdr');
  assert.equal(info?.bitDepth,8);
  assert.equal(await probeMp4(new Blob([new Uint8Array(40)])),null);
});
test('Archivo Samsung 8K no permite degradación automática',()=>{
  for(const destination of ['archive','instagram','facebook','tiktok','youtube']){
    const decision=decideVideoConversion(fixture(),destination,engine,30);
    assert.equal(decision.status,'blocked',destination);
    assert.match(decision.detail,/8K/);
  }
});
test('HDR, alta tasa de cámara lenta y FPS desconocidos bloquean la recodificación',()=>{
  const sdr=fixture({
    width:1920,height:1080,bitDepth:8,hdr:'sdr',frameRate:30,
    codec:'avc1',worthwhile:true,
  });
  assert.equal(decideVideoConversion({...sdr,hdr:'hdr-hlg'},'archive',engine,30).status,'blocked');
  assert.equal(decideVideoConversion({...sdr,frameRate:120},'archive',engine,60).status,'blocked');
  assert.equal(decideVideoConversion({...sdr,frameRate:null},'archive',engine,30).status,'blocked');
  assert.equal(decideVideoConversion({...sdr,variableFrameRate:true},'archive',engine,30).status,'blocked');
});
test('Máster conserva dimensiones; derivado social reduce resolución pero se avisa',()=>{
  const info=fixture({
    width:2160,height:3840,bitDepth:8,hdr:'sdr',codec:'avc1',
    worthWhile:true,worthwhile:true,
  });
  const archive=decideVideoConversion(info,'archive',engine,30);
  assert.equal(archive.status,'manual');
  assert.deepEqual([archive.targetWidth,archive.targetHeight],[2160,3840]);
  const social=decideVideoConversion(info,'instagram',engine,30);
  assert.equal(social.status,'manual');
  assert.deepEqual([social.targetWidth,social.targetHeight],[1080,1920]);
  assert.equal(social.changesResolution,true);
  assert.match(social.detail,/reduce la resolución/);
});
test('Un H.265 eficiente no se transforma a H.264 para ahorrar nube',()=>{
  const info=fixture({
    width:1920,height:1080,bitDepth:8,hdr:'sdr',codec:'hvc1',
    worthwhile:true,
  });
  assert.equal(decideVideoConversion(info,'archive',engine,30).status,'keep');
  assert.ok(highQualityBitrate(7680,4320,30)>=120_000_000);
});
test('No se permite añadir servicios de subida a ningún módulo local',()=>{
  const modules=['mp4-probe.ts','quality-policy.ts','local-video-analysis.ts','local-video-convert.ts','ConverterScreen.tsx'];
  for(const name of modules){
    const source=readFileSync(new URL('../src/features/converter/'+name,import.meta.url),'utf8');
    assert.doesNotMatch(source,/\bfetch\s*\(|XMLHttpRequest|sendBeacon\s*\(|\/api\/|cloudflare\.request/);
  }
});
