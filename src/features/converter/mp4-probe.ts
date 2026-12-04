/**
 * Minimal read-only ISO-BMFF (MP4/MOV) video probe. Reads box headers and the
 * moov atom with bounded memory; never reads gigabytes of mdat samples.
 * Conservative: unknown values remain unknown, NEVER inferred from a .mp4 suffix.
 */
export type Mp4Probe={
  codec:string|null;
  frameRate:number|null;
  variableFrameRate:boolean;
  bitDepth:number|null;
  hdr:'hdr-pq'|'hdr-hlg'|'sdr'|'unknown';
  colorPrimaries:string|null;
  transfer:string|null;
  width:number|null;
  height:number|null;
  verified:boolean;
};
type Box={type:string;start:number;end:number;payload:number};
type Fields={view:DataView;start:number;end:number};
const read4=(view:DataView,offset:number)=>String.fromCharCode(
  view.getUint8(offset),view.getUint8(offset+1),view.getUint8(offset+2),view.getUint8(offset+3));
function boxes(view:DataView,start:number,end:number):Box[]{
  const list:Box[]=[];
  for(let pos=start;pos+8<=end && list.length<2048;){
    let size=view.getUint32(pos),header=8;
    if(size===1){if(pos+16>end)break;const big=view.getBigUint64(pos+8);
      if(big>BigInt(Number.MAX_SAFE_INTEGER))break;
      size=Number(big);header=16;
    }else if(size===0)size=end-pos;
    if(size<header||pos+size>end)break;
    list.push({type:read4(view,pos+4),start:pos,end:pos+size,payload:pos+header});
    pos+=size;
  }
  return list;
}
const first=(view:DataView,area:Box|Fields,type:string)=>{
  const start='payload' in area?area.payload:area.start;
  return boxes(view,start,area.end).find(b=>b.type===type);
};
function child(view:DataView,area:Box|Fields,...names:string[]):Box|null{
  let found:Box|undefined;
  let current=area;
  for(const name of names){
    found=first(view,current,name);
    if(!found)return null;
    current=found;
  }
  return found??null;
}
function probeMoov(data:ArrayBuffer):Mp4Probe|null{
  const view=new DataView(data);
  const tracks=boxes(view,0,view.byteLength).filter(b=>b.type==='trak');
  for(const track of tracks){
    const mdia=child(view,track,'mdia'),hdlr=mdia&&child(view,mdia,'hdlr');
    if(!hdlr||hdlr.payload+12>hdlr.end||read4(view,hdlr.payload+8)!=='vide')continue;
    const mdhd=mdia&&child(view,mdia,'mdhd');
    let timeScale=0;
    if(mdhd){
      const version=view.getUint8(mdhd.payload);
      const tsOffset=mdhd.payload+(version===1?20:12);
      if(tsOffset+4<=mdhd.end)timeScale=view.getUint32(tsOffset);
    }
    const stbl=mdia&&child(view,mdia,'minf','stbl');
    if(!stbl)continue;
    let frameRate:number|null=null;
    let variableFrameRate=false;
    const stts=child(view,stbl,'stts');
    if(stts&&timeScale&&stts.payload+8<=stts.end){
      const entryCount=view.getUint32(stts.payload+4);
      let count=0,units=0,reference=0;
      if(entryCount>0&&entryCount<=100000&&stts.payload+8+entryCount*8<=stts.end){
        for(let i=0;i<entryCount;i++){
          const pos=stts.payload+8+i*8;
          const samples=view.getUint32(pos),delta=view.getUint32(pos+4);
          if(!samples||!delta){count=0;break;}
          if(reference&&delta!==reference)variableFrameRate=true;
          if(!reference)reference=delta;
          count+=samples;units+=samples*delta;
        }
        const rate=units>0?count*timeScale/units:0;
        if(rate>=1&&rate<=1000)frameRate=Math.round(rate*1000)/1000;
      }
    }
    const stsd=child(view,stbl,'stsd');
    if(!stsd||stsd.payload+16>stsd.end)continue;
    const entries=boxes(view,stsd.payload+8,stsd.end);
    const entry=entries[0];if(!entry)continue;
    const codec=entry.type;
    let width:number|null=null,height:number|null=null;
    if(entry.start+36<=entry.end){
      width=view.getUint16(entry.start+32);
      height=view.getUint16(entry.start+34);
    }
    const sampleChildren=boxes(view,entry.start+86,entry.end);
    let bitDepth:number|null=null;
    let hdr:Mp4Probe['hdr']='unknown';
    let colorPrimaries:string|null=null;
    let transfer:string|null=null;
    const hvcc=sampleChildren.find(b=>b.type==='hvcC');
    if(hvcc&&hvcc.payload+19<=hvcc.end)bitDepth=8+(view.getUint8(hvcc.payload+17)&7);
    const av1c=sampleChildren.find(b=>b.type==='av1C');
    if(av1c&&av1c.payload+4<=av1c.end)bitDepth=(view.getUint8(av1c.payload+2)&0x40)?
      ((view.getUint8(av1c.payload+2)&0x20)?12:10):8;
    if(codec==='avc1'||codec==='avc3')bitDepth=8; // common AVC consumer 8-bit
    const colr=sampleChildren.find(b=>b.type==='colr');
    if(colr&&colr.payload+10<=colr.end){
      const kind=read4(view,colr.payload);
      if(kind==='nclx'||kind==='nclc'){
        const primaries=view.getUint16(colr.payload+4);
        const trc=view.getUint16(colr.payload+6);
        colorPrimaries=primaries===9?'BT.2020':primaries===1?'BT.709':'Código '+primaries;
        transfer=trc===16?'PQ':trc===18?'HLG':trc===1?'BT.709':'Código '+trc;
        hdr=trc===16?'hdr-pq':trc===18?'hdr-hlg':
          trc===1&&primaries===1?'sdr':'unknown';
      }
    }
    return {codec,frameRate,variableFrameRate,bitDepth,hdr,
      colorPrimaries,transfer,width,height,verified:true};
  }
  return null;
}
async function rootHeader(file:Blob,offset:number):Promise<{size:number;type:string}|null>{
  if(offset+8>file.size)return null;
  const b=await file.slice(offset,Math.min(file.size,offset+16)).arrayBuffer();
  const v=new DataView(b),base=v.getUint32(0),type=read4(v,4);
  if(base===0)return {type,size:file.size-offset};
  if(base===1){
    if(b.byteLength<16)return null;
    const big=v.getBigUint64(8);
    if(big>BigInt(Number.MAX_SAFE_INTEGER))return null;
    return {type,size:Number(big)};
  }
  return {type,size:base};
}
export async function probeMp4(file:Blob):Promise<Mp4Probe|null>{
  if(file.size<16)return null;
  // For huge recordings, mdat can span gigabytes; seek by atom sizes.
  let offset=0;
  for(let i=0;i<256&&offset+8<=file.size;i++){
    const h=await rootHeader(file,offset);
    if(!h||h.size<8||offset+h.size>file.size)break;
    if(h.type==='moov'){
      if(h.size>32*1024*1024)return null;
      const buffer=await file.slice(offset,offset+h.size).arrayBuffer();
      // moov starts with its own 8/16 byte header.
      const v=new DataView(buffer);
      const start=v.getUint32(0)===1?16:8;
      return probeMoov(buffer.slice(start));
    }
    offset+=h.size;
  }
  return null;
}
