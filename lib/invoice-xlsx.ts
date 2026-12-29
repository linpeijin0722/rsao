import {inflateRawSync,deflateRawSync} from 'node:zlib';
import {validInvoiceCarrier} from './invoice-format';
import {invoiceTemplateBase64} from './invoice-template';
// Only the bundled, trusted template is read here; this is not an uploaded ZIP parser.
export function templateEntries(){
 const zip=Buffer.from(invoiceTemplateBase64,'base64'),entries=new Map<string,Buffer>();
 let end=zip.length-22;while(end>=0&&zip.readUInt32LE(end)!==0x06054b50)end--;
 if(end<0)throw Error('發票範本損壞');let offset=zip.readUInt32LE(end+16);
 for(let n=0;n<zip.readUInt16LE(end+10);n++){
  if(zip.readUInt32LE(offset)!==0x02014b50)throw Error('發票範本格式錯誤');
  const method=zip.readUInt16LE(offset+10),size=zip.readUInt32LE(offset+20),length=zip.readUInt16LE(offset+28),extra=zip.readUInt16LE(offset+30),comment=zip.readUInt16LE(offset+32),local=zip.readUInt32LE(offset+42),name=zip.subarray(offset+46,offset+46+length).toString();
  const start=local+30+zip.readUInt16LE(local+26)+zip.readUInt16LE(local+28),compressed=zip.subarray(start,start+size);
  if(![0,8].includes(method))throw Error('發票範本壓縮格式錯誤');entries.set(name,method===8?inflateRawSync(compressed):Buffer.from(compressed));offset+=46+length+extra+comment;
 }return entries;
}
function crc32(bytes:Buffer){let value=0xffffffff;for(const b of bytes){value^=b;for(let i=0;i<8;i++)value=(value>>>1)^((value&1)?0xedb88320:0)}return (value^0xffffffff)>>>0}
function zipEntries(entries:Map<string,Buffer>){
 const parts:Buffer[]=[],directory:Buffer[]=[];let offset=0;
 for(const [name,bytes] of entries){const filename=Buffer.from(name),compressed=deflateRawSync(bytes),crc=crc32(bytes),local=Buffer.alloc(30),central=Buffer.alloc(46);
  local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);local.writeUInt16LE(8,8);local.writeUInt16LE(0x21,12);local.writeUInt32LE(crc,14);local.writeUInt32LE(compressed.length,18);local.writeUInt32LE(bytes.length,22);local.writeUInt16LE(filename.length,26);
  central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(0x800,8);central.writeUInt16LE(8,10);central.writeUInt16LE(0x21,14);central.writeUInt32LE(crc,16);central.writeUInt32LE(compressed.length,20);central.writeUInt32LE(bytes.length,24);central.writeUInt16LE(filename.length,28);central.writeUInt32LE(offset,42);
  parts.push(local,filename,compressed);directory.push(central,filename);offset+=30+filename.length+compressed.length;
 }const central=Buffer.concat(directory),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.size,8);end.writeUInt16LE(entries.size,10);end.writeUInt32LE(central.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...parts,central,end]);
}
const xml=(value:string)=>value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
export function invoiceXlsx(rows:(string|number)[][]){
 if(!rows.length||rows.length>10000||rows.some(r=>r.length!==19))throw Error('匯出資料筆數或欄位錯誤');
 for(const row of rows){if(row[2]!=='會員載具'||!validInvoiceCarrier(row[3])||row[3]!==row[4])throw Error('會員載具格式不符合光貿規則，請補上有效信箱或台灣手機');if(String(row[8]||'').length>100)throw Error('買方地址不可超過100字')}
 const entries=templateEntries(),key='xl/worksheets/sheet1.xml',source=entries.get(key)!.toString(),header=source.match(/<row\b[^>]*r="1"[^>]*>[\s\S]*?<\/row>/)?.[0];if(!header)throw Error('發票範本缺少欄位名稱');
 const data=rows.map((row,index)=>{const n=index+2;return `<row r="${n}" spans="1:19">`+row.map((value,col)=>{const cell=String.fromCharCode(65+col)+n;
  if([13,15,16].includes(col)){if(typeof value!=='number'||!Number.isFinite(value))throw Error('發票金額格式錯誤');return `<c r="${cell}"><v>${value}</v></c>`}
  // Inline strings keep leading zeros and never turn user text into formulas.
  return `<c r="${cell}" s="1" t="inlineStr"><is><t xml:space="preserve">${xml(String(value))}</t></is></c>`;
 }).join('')+'</row>'}).join('');
 entries.set(key,Buffer.from(source.replace(/<sheetData>[\s\S]*?<\/sheetData>/,'<sheetData>'+header+data+'</sheetData>').replace(/<dimension[^>]*\/>/,`<dimension ref="A1:S${rows.length+1}"/>`).replace(/<selection[^>]*\/>/,'<selection activeCell="A1" sqref="A1"/>')));
 entries.delete('xl/calcChain.xml');
 for(const rel of ['xl/_rels/workbook.xml.rels','[Content_Types].xml'])entries.set(rel,Buffer.from(entries.get(rel)!.toString().replace(/<(?:Relationship|Override)\b[^>]*(?:calcChain)[^>]*\/>/g,'')));
 const workbook=entries.get('xl/workbook.xml')!.toString().replace(/<mc:AlternateContent[\s\S]*?<\/mc:AlternateContent>/g,'').replace(/<calcPr[^>]*\/>/,'<calcPr calcMode="autoNoTable" fullCalcOnLoad="1" iterate="1" iterateCount="100" iterateDelta="0.001"/>');entries.set('xl/workbook.xml',Buffer.from(workbook));
 return zipEntries(entries);
}
