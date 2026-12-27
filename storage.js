/* Local-only store. All invoices and attachments stay in this browser's IndexedDB.
   The API adapter can be replaced with a NAS server without changing the register UI. */
(function(root){
'use strict';
const DB_NAME='invoice-register-local-v1', STORE='invoices';
const allowed=['HKD','CNY','USD','EUR','JPY','GBP','MOP','SGD','TWD'];
const sanitize=(v,n=300)=>String(v??'').trim().slice(0,n);
const norm=v=>sanitize(v).toLowerCase();
let dbPromise;
function db(){
 if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB_NAME,1);
  req.onupgradeneeded=()=>{const s=req.result.createObjectStore(STORE,{keyPath:'id'});s.createIndex('received_at','received_at');};
  req.onsuccess=()=>{const conn=req.result;conn.onversionchange=()=>{conn.close();dbPromise=undefined;};resolve(conn);};
  req.onerror=()=>{dbPromise=undefined;reject(Error('瀏覽器未允許本機儲存。請用正常瀏覽模式開啟。'));};
 });
 return dbPromise;
}
const asPromise=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
async function transaction(mode,work){const conn=await db(),tx=conn.transaction(STORE,mode),store=tx.objectStore(STORE);const done=new Promise((res,rej)=>{tx.oncomplete=res;tx.onabort=()=>rej(tx.error||Error('操作已取消'));tx.onerror=()=>rej(tx.error||Error('儲存失敗'));});try{const r=await work(store);await done;return r;}catch(e){try{tx.abort();}catch{}await done.catch(()=>{});throw e;}}
const getAll=()=>transaction('readonly',s=>asPromise(s.getAll()));
const get=id=>transaction('readonly',s=>asPromise(s.get(id)));
function publicRow(row){const {blob,hash,...rest}=row;return rest;}
const hashBytes=async(bytes)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
const duplicate=(rows,r)=>rows.some(x=>x.id!==r.id&&((r.hash&&x.hash===r.hash)||(r.invoice_no&&norm(x.company)===norm(r.company)&&norm(x.invoice_no)===norm(r.invoice_no))));
function normalize(d,id){const company=sanitize(d.company),invoice_no=sanitize(d.invoice_no,100),received=new Date(d.received_at),amount=Math.round(Number(d.amount)*100),currency=sanitize(d.currency,3).toUpperCase();
 if(!company||!d.received_at||isNaN(received)||d.amount===''||d.amount==null||!Number.isSafeInteger(amount)||amount<0||amount>999999999999||!allowed.includes(currency))throw Error('請輸入公司、有效收件日期、金額及貨幣。');
 const date=v=>{const s=sanitize(v,10);if(s&&(!/^\d{4}-\d{2}-\d{2}$/.test(s)||isNaN(Date.parse(s))))throw Error('日期格式不正確。');return s;};
 return {id,company,invoice_no,invoice_date:date(d.invoice_date),received_at:received.toISOString(),amount_cents:amount,currency,project:sanitize(d.project,140),category:sanitize(d.category,40),status:d.status==='paid'?'paid':'unpaid',paid_date:d.status==='paid'?date(d.paid_date):'',notes:sanitize(d.notes,2000),updated_at:new Date().toISOString()};}
const mimeFor=name=>({pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',heic:'image/heic',heif:'image/heif'})[String(name).split('.').pop().toLowerCase()];
async function fileFields(upload){if(!upload||typeof upload==='string'||!upload.size)return null;if(upload.size>15*1024*1024)throw Error('每份文件上限 15 MB。');const filename=sanitize(upload.name,240),mime=mimeFor(filename);if(!mime)throw Error('只支援 PDF 或圖片。');const bytes=await upload.arrayBuffer();return {filename,mime,hash:await hashBytes(bytes),blob:new Blob([bytes],{type:mime})};}
async function api(path,opts={}){const method=opts.method||'GET';if(path==='/api/invoices'&&method==='GET')return (await getAll()).sort((a,b)=>b.received_at.localeCompare(a.received_at)).map(publicRow);const match=path.match(/^\/api\/invoices\/([a-f0-9-]{36})$/),id=match?.[1];
 if(method==='DELETE'&&id){return transaction('readwrite',async s=>{await asPromise(s.delete(id));return {ok:true};});}
 if((method==='POST'&&path==='/api/invoices')||(method==='PUT'&&id)){
  const form=opts.body,d=JSON.parse(form.get('data')||'{}'),row=normalize(d,id||crypto.randomUUID()),file=await fileFields(form.get('file'));
  return transaction('readwrite',async s=>{const old=id?await asPromise(s.get(id)):null;if(id&&!old)throw Error('找不到紀錄');const merged={...(old||{filename:'',mime:'',hash:'',blob:null}),...row,...(file||{})};const rows=await asPromise(s.getAll());if(duplicate(rows,merged))throw Error('此原始文件或相同公司及 Invoice No. 已存在。');await asPromise(s.put(merged));return publicRow(merged);});
 }
 throw Error('不支援的操作');}
async function attachment(id){return (await get(id))?.blob||null;}
function encode(bytes){let s='';for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(s);}
function decode(s){const a=atob(s),out=new Uint8Array(a.length);for(let i=0;i<a.length;i++)out[i]=a.charCodeAt(i);return out;}
async function backup(){const rows=await getAll();return {format:'invoice-register-local',version:1,created_at:new Date().toISOString(),records:await Promise.all(rows.map(async r=>({...publicRow(r),attachment_base64:r.blob?encode(new Uint8Array(await r.blob.arrayBuffer())):null})))};}
async function restore(data){if(data?.format!=='invoice-register-local'||data.version!==1||!Array.isArray(data.records)||data.records.length>10000)throw Error('不支援的備份格式。');
 const candidates=[];for(const old of data.records){if(!old||typeof old!=='object')throw Error('無效備份紀錄');const row=normalize({...old,amount:Number(old.amount_cents)/100},crypto.randomUUID());let file={filename:'',mime:'',hash:'',blob:null};if(old.attachment_base64){if(typeof old.attachment_base64!=='string'||old.attachment_base64.length>22*1024*1024)throw Error('無效或過大的附件');const mime=mimeFor(old.filename);if(!mime)throw Error('不支援的附件格式');const bytes=decode(old.attachment_base64);if(bytes.length>15*1024*1024)throw Error('附件超過 15 MB');file={filename:sanitize(old.filename,240),mime,hash:await hashBytes(bytes),blob:new Blob([bytes],{type:mime})};}candidates.push({...row,...file});}
 return transaction('readwrite',async s=>{const rows=await asPromise(s.getAll());let added=0,skipped=0;for(const row of candidates){if(duplicate(rows,row)||(!row.invoice_no&&!row.hash&&rows.some(r=>r.company===row.company&&r.amount_cents===row.amount_cents&&r.currency===row.currency&&r.received_at===row.received_at))){skipped++;continue;}await asPromise(s.put(row));rows.push(row);added++;}return {added,skipped};});}
// Only the fields needed for local duplicate detection; no attachment data is returned.
async function duplicateKeys(){return (await getAll()).map(({company,invoice_no,hash})=>({company,invoice_no,hash}));}
root.InvoiceStorage={api,attachment,backup,restore,duplicateKeys};
})(window);
