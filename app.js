'use strict';
const baseURL=new URL('./',document.baseURI);const asset=(p)=>new URL(p,baseURL).href;
const $=id=>document.getElementById(id),fields=['company','invoice_no','amount','currency','received_at','invoice_date','project','category','status','paid_date','notes'];
const icons=n=>'<svg class="icon" aria-hidden="true"><use href="#'+n+'"/></svg>';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let records=[],filtered=[],editing=null,selectedFile=null,recognizing=false,requestId=0,loaded=false,busy=false,toastTimer;
const localInput=(value=new Date())=>new Date(new Date(value).getTime()+8*3600000).toISOString().slice(0,16);
const hkParts=(value)=>{const d=new Date(value);if(isNaN(d))return ['',''];const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d);const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return [p.year+'-'+p.month+'-'+p.day,p.hour+':'+p.minute];};
const hkDisplay=v=>hkParts(v).join(' ');
const month=v=>hkParts(v)[0].slice(0,7);
const today=()=>localInput().slice(0,10);
const money=(num,c='HKD')=>c+' '+(num/100).toLocaleString('en-HK',{minimumFractionDigits:2,maximumFractionDigits:2});
const norm=s=>String(s??'').trim().toLowerCase();
function showToast(msg){$('toast').textContent=msg;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3500);}
async function api(path,opts={}){return window.InvoiceStorage.api(path,opts);}
function options(el,values,first){const current=el.value;el.replaceChildren(new Option(first,''),...values.map(v=>new Option(v,v)));if(values.includes(current))el.value=current;}
function unique(k){return [...new Set(records.map(r=>r[k]).filter(Boolean))].sort((a,b)=>a.localeCompare(b));}
function refreshOptions(){options($('projectFilter'),unique('project'),'所有工程');options($('monthFilter'),[...new Set(records.map(r=>month(r.received_at)))].sort().reverse(),'所有月份');$('companies').replaceChildren(...unique('company').map(v=>new Option(v,v)));$('projects').replaceChildren(...unique('project').map(v=>new Option(v,v)));}
function stat(id,rows){const sums={};rows.forEach(r=>sums[r.currency]=(sums[r.currency]||0)+r.amount_cents);const keys=Object.keys(sums);$(id).textContent=keys.length?keys.sort().map(c=>money(sums[c],c)).join(' / '):money(0);$(id).classList.toggle('smallval',keys.length>1);}
function render(){const q=norm($('search').value),project=$('projectFilter').value,m=$('monthFilter').value,s=$('statusFilter').value;filtered=records.filter(r=>(!q||[r.company,r.invoice_no,r.project,r.notes,r.category,r.filename].some(x=>norm(x).includes(q)))&&(!project||project===r.project)&&(!m||month(r.received_at)===m)&&(!s||s===r.status));const paid=records.filter(r=>r.status==='paid'),unpaid=records.filter(r=>r.status!=='paid');if(loaded){$('totalCount').textContent=records.length+' 張';stat('totalMoney',records);stat('unpaidMoney',unpaid);stat('paidMoney',paid);$('unpaidCount').textContent=unpaid.length+' 張發票';$('paidCount').textContent=paid.length+' 張發票';$('totalOther').textContent='按貨幣分開合計';}
$('listCount').textContent=loaded?'('+records.length+')':'';$('resultCount').textContent=loaded?'顯示 '+filtered.length+' / '+records.length+' 張發票':'載入中…';
$('exportBtn').disabled=!filtered.length;$('empty').classList.toggle('hidden',!loaded||filtered.length>0);$('tableWrap').classList.toggle('hidden',!filtered.length);$('mobileRows').classList.toggle('hidden',!filtered.length);
$('emptyTitle').textContent=records.length?'沒有符合條件的發票':'未有發票紀錄';$('emptyText').textContent=records.length?'試下修改搜尋或清除篩選。':'上傳第一份 PDF 或相片，開始建立 Invoice Register。';$('emptyAdd').hidden=!!records.length;$('sampleBtn').hidden=!!records.length;
const button=(r)=>'<div class="actions">'+(r.filename?'<button class="small" data-file="'+r.id+'" title="下載原始文件" aria-label="下載原始文件">'+icons('doc')+'<span>文件</span></button>':'')+'<button class="small" data-edit="'+r.id+'" title="編輯">'+icons('edit')+'編輯</button></div>';
const badge=r=>'<span class="badge '+(r.status==='paid'?'paid':'')+'">'+(r.status==='paid'?'已付款':'未付款')+'</span>';
$('rows').innerHTML=filtered.map(r=>{const [d,t]=hkParts(r.received_at);return '<tr><td>'+esc(d)+'<div class="secondaryline">'+esc(t)+'</div></td><td><div class="co" title="'+esc(r.company)+'">'+esc(r.company)+'</div><div class="secondaryline">'+esc(r.invoice_no||'未填 Invoice No.')+(r.category?' · '+esc(r.category):'')+'</div></td><td>'+esc(r.project||'—')+'</td><td class="money">'+money(r.amount_cents,r.currency)+'</td><td>'+badge(r)+'</td><td>'+button(r)+'</td></tr>';}).join('');
$('mobileRows').innerHTML=filtered.map(r=>'<div class="mobile-row"><div class="mobile-top"><div class="co">'+esc(r.company)+'</div><div class="money">'+money(r.amount_cents,r.currency)+'</div></div><div class="mobile-meta">'+esc(r.invoice_no||'未填 Invoice No.')+' · '+esc(r.project||'未分類工程')+'<br>收件：'+hkDisplay(r.received_at)+'</div><div class="mobile-bottom">'+badge(r)+button(r)+'</div></div>').join('');
}
async function load(){try{records=await api('/api/invoices');loaded=true;$('syncText').textContent='本機儲存';$('syncDot').classList.remove('off');$('loadError').classList.add('hidden');refreshOptions();render();}catch(e){$('syncText').textContent='未能讀取本機';$('syncDot').classList.add('off');$('loadError').textContent=e.message;$('loadError').classList.remove('hidden');$('resultCount').textContent='載入失敗';}}
function recognition(msg,warning=false,percent=null){$('recognition').hidden=false;$('recognition').classList.toggle('warn',warning);$('recText').textContent=msg;$('progress').hidden=percent===null;$('bar').style.width=(percent||0)+'%';}
function formErr(msg){$('formError').textContent=msg;$('formError').hidden=!msg;}
function setFileLabel(){const name=selectedFile?.name||editing?.filename||'';$('fileLabel').textContent=name||'未選擇文件';$('fileInfo').textContent=selectedFile?(selectedFile.size/1024).toFixed(0)+' KB · 待儲存':editing?.filename?'原始文件已儲存':'PDF 或相片 · 最大 15 MB';$('viewFile').hidden=!name;}
function openEditor(row=null){$('changeFile').hidden=false;$('saveBtn').textContent='確認並儲存';requestId++;recognizing=false;editing=row;selectedFile=null;$('invoiceForm').reset();fields.forEach(k=>{let v=row?.[k]??'';if(k==='currency')v=row?.currency||'HKD';if(k==='status')v=row?.status||'unpaid';if(k==='received_at')v=localInput(row?.received_at||new Date());if(k==='amount')v=row?String(row.amount_cents/100):'';$(k).value=v;});$('paid_date').disabled=$('status').value!=='paid';$('recognition').hidden=true;$('deleteBtn').hidden=!row;$('formTitle').textContent=row?'編輯發票':'新增發票';$('formSub').textContent=row?'更新或查看原始發票':'確認資料後儲存';$('saveBtn').disabled=false;formErr('');setFileLabel();if(!$('editor').open)$('editor').showModal();}
function closeEditor(){if(busy)return;requestId++;recognizing=false;$('editor').close();selectedFile=null;editing=null;if(typeof finishBatchEdit==='function')finishBatchEdit();}
function setBusy(v){busy=v;$('saveBtn').disabled=v||recognizing;$('saveBtn').textContent=v?'儲存中…':'確認並儲存';$('deleteBtn').disabled=v;$('closeEditor').disabled=v;$('cancelBtn').disabled=v;}
function clickFile(inEditor=false,camera=false){const input=camera?$('cameraInput'):$('uploadInput');input.dataset.inEditor=String(inEditor);input.value='';input.click();}
async function acceptFile(file,inEditor=false){if(!file)return;if(!inEditor||!$('editor').open)openEditor();if(!/\.(pdf|png|jpe?g|webp|heic|heif)$/i.test(file.name)){formErr('請選擇 PDF、JPG、PNG、WebP 或 HEIC 相片。');return;}if(file.size>15*1024*1024){formErr('每份文件上限 15 MB。');return;}selectedFile=file;setFileLabel();formErr('');const req=++requestId;recognizing=true;$('saveBtn').disabled=true;recognition('正在讀取文件…',false,12);
try{const result=await recognizeFile(file,(msg,p)=>{if(req===requestId)recognition(msg,false,p);});if(req!==requestId)return;let count=0;for(const [key,val] of Object.entries(result.fields)){if(val!==''&&val!=null&&$(key)&&(!editing||!$(key).value)){if(key==='currency'&&![...$(key).options].some(o=>o.value===val))continue;$(key).value=val;count++;}}
const notices=[];
if(result.documentType==='quotation')notices.push('注意：此文件辨識為 Quotation（報價單），並非正式 Invoice；如要記錄，請先核對。');
if(result.amountSource)notices.push('金額來源：'+result.amountSource+'。');
if(result.rounded)notices.push('文件金額有超過兩位有效小數，已四捨五入至兩位。');
if(result.fields.amount===undefined)notices.push('未能可靠辨識金額，請手動輸入。');
if(result.fields.amount!==undefined&&!result.fields.currency)notices.push('未能確定貨幣，請手動核對。');
recognition((count?'已擷取 '+count+' 項資料（'+result.method+'）。請對照原始文件，確認公司、編號、金額及貨幣。':'未能找出可靠的發票資料，請手動填寫。')+(notices.length?'\n'+notices.join('\n'):''),!count||result.documentType==='quotation'||result.fields.amount===undefined||!result.fields.currency||result.rounded);
}catch(e){if(req===requestId)recognition('未能自動辨識此文件：'+(e.message||'未知錯誤')+'。仍可手動輸入及儲存原始文件。',true);}finally{if(req===requestId){recognizing=false;$('saveBtn').disabled=busy;}}}
const pdfPacks=new Map();
class PackedPdfDataFactory{
 constructor(){}
 async fetch({kind,filename}){
  if(kind==='cMapUrl'||kind==='standardFontDataUrl'){
   const pack=kind==='cMapUrl'?'cmaps':'fonts';
   if(!pdfPacks.has(pack))pdfPacks.set(pack,fetch(asset('assets/'+pack+'-pack.json')).then(r=>{if(!r.ok)throw Error('PDF resource pack unavailable');return r.json();}));
   const data=(await pdfPacks.get(pack))[filename];if(!data)throw Error('Missing built-in PDF resource: '+filename);
   const s=atob(data),bytes=new Uint8Array(s.length);for(let i=0;i<s.length;i++)bytes[i]=s.charCodeAt(i);return bytes;
  }
  if(kind==='wasmUrl'&&/^[a-z0-9_.-]+$/i.test(filename)){const r=await fetch(asset('assets/'+filename));if(!r.ok)throw Error('Missing PDF decoder');return new Uint8Array(await r.arrayBuffer());}
  throw Error('Unknown PDF resource');
 }
}
async function recognizeFile(file,progress){let text='',method='PDF 文字擷取';const isPDF=/\.pdf$/i.test(file.name);let pdf;
if(isPDF){const lib=await import(asset('assets/pdf.min.mjs'));lib.GlobalWorkerOptions.workerSrc=asset('assets/pdf.worker.min.mjs');pdf=await lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),wasmUrl:asset('assets/'),useSystemFonts:true,cMapUrl:asset('assets/'),cMapPacked:true,standardFontDataUrl:asset('assets/'),useWorkerFetch:false,BinaryDataFactory:PackedPdfDataFactory,isEvalSupported:false}).promise;
try{for(let i=1;i<=Math.min(pdf.numPages,8);i++){const p=await pdf.getPage(i),content=await p.getTextContent();text+=rebuildPdfLines(content)+'\n';}
if(text.trim().length>=35){return {...parseInvoice(text),method};}
progress('PDF 似乎係掃描文件，開始 OCR…',25);const images=[];for(let i=1;i<=Math.min(pdf.numPages,3);i++){const page=await pdf.getPage(i),v=page.getViewport({scale:Math.min(2,1600/page.getViewport({scale:1}).width)});const canvas=document.createElement('canvas');canvas.width=Math.ceil(v.width);canvas.height=Math.ceil(v.height);await page.render({canvasContext:canvas.getContext('2d'),viewport:v,canvas}).promise;images.push(canvas);}text=await ocr(images,progress);method='英文 OCR（最多首三頁）';
}finally{await pdf.destroy();}
}else{if(/\.(heic|heif)$/i.test(file.name)){// Safari support varies
const img=await loadImage(file);text=await ocr([img],progress);
}else{text=await ocr([await loadImage(file)],progress);}method='英文 OCR';}
return {...parseInvoice(text),method};}
async function loadImage(file){const url=URL.createObjectURL(file);try{const image=new Image();image.src=url;await image.decode();const scale=Math.min(1,2200/Math.max(image.width,image.height));const canvas=document.createElement('canvas');canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);return canvas;}finally{URL.revokeObjectURL(url);}}
let ocrLib;
async function ocr(images,progress){progress('載入 OCR 模型（首次可能需時）…',18);if(!ocrLib)ocrLib=import(asset('assets/tesseract.esm.min.js'));const {default:T}=await ocrLib;let worker;try{worker=await T.createWorker('eng',1,{workerPath:asset('assets/ocr-worker.js'),corePath:asset('assets/tesseract-core-lstm.js'),langPath:asset('assets'),gzip:true,cacheMethod:'none',workerBlobURL:false,logger:m=>{if(m.progress!==undefined)progress('OCR：'+(m.status==='recognizing text'?'辨識文字':'載入辨識模型')+'…',20+Math.round(m.progress*70));}});let text='';for(const image of images){const r=await worker.recognize(image);text+=r.data.text+'\n';}return text;}finally{if(worker)await worker.terminate();}}
/* Rebuild rows from physical PDF text positions rather than the PDF object order. */
function rebuildPdfLines(content){
 // Explicit whitespace and physical gaps preserve word boundaries; adjacent glyphs
 // in individually positioned PDFs (and numeric values) must not gain spaces.
 const positioned=content.items.filter(x=>x.str?.length&&x.transform?.length>=6).map(x=>({str:x.str,x:x.transform[4],y:x.transform[5],width:Math.abs(x.width||0),height:Math.abs(x.height||x.transform[3]||10)})).sort((a,b)=>b.y-a.y||a.x-b.x);
 const rows=[];
 for(const item of positioned){
  if(!item.str.trim())continue;
  const last=rows.at(-1),tolerance=Math.min(3,Math.max(1.4,item.height*.24));
  if(last&&Math.abs(last.y-item.y)<=tolerance)last.items.push(item);else rows.push({y:item.y,items:[item]});
 }
 // A few PDF generators emit one positioned glyph per text object.
 const glyphs=positioned.filter(x=>x.str.trim());
 const fragmented=glyphs.length>=30&&glyphs.filter(x=>x.str.trim().length===1).length/glyphs.length>=.65;
 return rows.map(row=>{
  const items=row.items.sort((a,b)=>a.x-b.x);
  if(!fragmented)return items.map(item=>item.str.trim()).join(' ');
  let line='',prev;
  for(const item of items){
   if(prev){
    const gap=item.x-(prev.x+prev.width),spaceThreshold=Math.max(.45,Math.min(prev.height,item.height)*.13);
    if(gap>spaceThreshold||/\s$/.test(prev.str)||/^\s/.test(item.str))line+=' ';
   }
   line+=item.str.trim();prev=item;
  }
  return line;
 }).join('\n');
}
function parseInvoice(text){
 const lines=text.split(/\r?\n/).map(l=>l.replace(/\s+/g,' ').trim()).filter(Boolean),joined=lines.join('\n'),fields={};
 const head=lines.slice(0,25).join('\n');
 const invoiceHeading=lines.slice(0,30).filter(l=>!/\bpro[ -]?forma\s+invoice\b/i.test(l)).map(l=>l.match(/\b(?:tax\s+)?invoice\s+(?:(?:no\.?|number|#)\s*[:：]?\s*)?([A-Z0-9][A-Z0-9._\/-]{2,49})\s*$/i)).find(m=>m&&/\d/.test(m[1])&&!/\bpro[ -]?forma\s+invoice/i.test(m[0]));
 const isInvoice=Boolean(invoiceHeading)||lines.slice(0,30).some(l=>/^\s*(?:TAX\s+)?INVOICE\s*(?:[：:]|$)/i.test(l)||/^(?:發票|发票)\s*$/.test(l));
 const quoted=!isInvoice&&/(?:\b(?:itemi[sz]ed\s+quotation|quotation|price\s+quotation|quote\s+no\.?|pro[ -]?forma\s+invoice)\b|報價單|报价单)/i.test(head);
 const documentType=quoted?'quotation':'invoice';
 const companySuffix=/(?:\bltd\.?\b|\blimited\b|\bco\.?\s*,?\s*ltd\.?\b|有限公司|公司|\binc\.?\b|\bllc\b|\bcorporation\b)/i;
 const cleanCompany=v=>v.replace(/^(?:TAX INVOICE|INVOICE|QUOTATION)\s+/i,'').replace(/^["“]|["”]$/g,'').trim();
 // Prefer explicit supplier / seller, then a cheque payee, then a business name above the customer block.
 let company='';
 for(const l of lines){
  const m=l.match(/^(?:supplier|vendor|seller|issued\s+by|供應商|供应商|賣方|销售方|公司名稱)\s*[:：]\s*(.+)$/i);
  if(m&&companySuffix.test(m[1])){company=cleanCompany(m[1]);break;}
 }
 if(!company){
  const payee=joined.match(/(?:cheques?\s+(?:should\s+be\s+)?(?:made\s+)?payable\s+to|cheques?\s+(?:made\s+)?in\s+favour\s+of|payable\s+to)\s*["“]([^"”\n]{3,150})["”]/i);
  if(payee&&companySuffix.test(payee[1]))company=cleanCompany(payee[1]);
 }
 const customerIndex=lines.findIndex(l=>/^(?:bill\s*to|sold\s*to|ship\s*to|invoice\s*to|to\s*[:：]|customer\s*[:：]|買方|客戶|送貨地址)/i.test(l));
 const headerLines=lines.slice(0,customerIndex>=0?Math.min(customerIndex,25):Math.min(25,lines.length));
 const likelyBusiness=l=>companySuffix.test(l)&&l.length>=3&&l.length<150&&!/^(?:invoice\b|quotation\b|bill\s*to\b|sold\s*to\b|ship\s*to\b|to\s*[:：]|customer\b|date\b|address\b|payment\b|bank\b|tel\b|fax\b|e-?mail\b|website\b|\d|registered\b)/i.test(l)&&!/(?:\bwww\.|https?:\/\/|@|\baccount\b|\bconditions\b|\btelephone\b|\broad\b|\bstreet\b)/i.test(l);
 if(!company)company=headerLines.find(likelyBusiness)||'';
 if(!company){const candidate=headerLines.find(l=>/\b(engineering|construction|transportation|trading|supplies|materials|services)\b/i.test(l)&&l.length<100&&!/[:：]|invoice|quotation|address/i.test(l));if(candidate)company=candidate;}
 if(!company){
  const footer=lines.slice(-12).filter(likelyBusiness);
  company=footer.find(l=>l===l.toUpperCase())||footer.find(l=>!/(?:accepted|confirmed|for\s*&\s*on\s+behalf)/i.test(l))||'';
 }
 if(company)fields.company=cleanCompany(company).slice(0,300);
 const no=joined.match(/(?:invoice\s*(?:no\.?|number|#|ref\.?|n[°º])|發票\s*(?:編號|号码|號碼|號)|发票\s*(?:编号|号码|号))\s*[:：#]?\s*([A-Z0-9][A-Z0-9._\/-]{1,49})/i);
 if(no&&!/^(date|number|no|total)$/i.test(no[1]))fields.invoice_no=no[1];
 else if(invoiceHeading)fields.invoice_no=invoiceHeading[1];
 else if(quoted){const ref=joined.match(/(?:\b(?:quotation|quote)\s*(?:no\.?|number|ref\.?)|\b(?:[A-Z]{2,10}\s+)?ref\.|報價單編號|报价单编号)\s*[:：#]?\s*([A-Z0-9][A-Z0-9._\/-]{2,49})/i);if(ref)fields.invoice_no=ref[1];}
 // Monetary values are anchored directly after a total label; accept all decimal precision.
 const curToken='(?:HK\\s*\\$|US\\s*\\$|HKD|USD|CNY|RMB|EUR|JPY|GBP|MOP|SGD|TWD|人民幣|人民币|\\$|[¥￥€£])';
 const valuePattern=new RegExp('^\\s*[:：=]?\\s*(?:\\(\\s*('+curToken+')\\s*\\)\\s*)?(?:('+curToken+')\\s*)?([+-]?(?:\\d{1,3}(?:[,，]\\d{3})+|\\d+)(?:\\.\\d+)?)(?![\\d.,，])(?:\\s*('+curToken+'))?','i');
 function moneyAtStart(s){
  const m=s.match(valuePattern);if(!m)return null;
  const after=s.slice(m[0].length);if(/^\s*(?:\/|%|kg\b|mm\b|pcs?\b|sheet\b)/i.test(after))return null;
  const amount=Number(m[3].replace(/[,，]/g,''));if(!Number.isFinite(amount)||amount<0||amount>9999999999.99)return null;
  return {amount,raw:m[3],cur:m[1]||m[2]||m[4]||'',consumed:m[0].length};
 }
 const patterns=[
  {re:/\btotal\s+amount\s+(?:due|payable)\b/ig,weight:95},
  {re:/\b(?:grand\s*total|invoice\s*total|total\s*invoice\s*amount|total\s*amount)\b|(?:價稅合計|价税合计|總金額|总金额|總計金額|总计金额|合計金額|合计金额)/ig,weight:100},
  {re:/\b(?:total\s*(?:amount\s*)?(?:due|payable)|amount\s*(?:due|payable)|net\s*(?:total|amount))\b|(?:應付金額|应付金额|應付總額|应付总额)/ig,weight:90},
  {re:/\bbalance\s*due\b/ig,weight:80},
  {re:/\b(?:total|total\s*cost)\b|總計|總額|总计|总额|合計|合计/ig,weight:65},
  ...(quoted?[{re:/\b(?:sale\s*total|total\s*sale|sale)\b/ig,weight:96}]:[]),
  {re:/\b(?:sales\s*amount|sales\s*total)\b/ig,weight:45}
 ];
 const candidates=[];
 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  for(const {re,weight} of patterns){
   re.lastIndex=0;
   for(const match of line.matchAll(re)){
    const before=line.slice(0,match.index);
    if(/(?:sub\s*[- ]?\s*|previous\s*|estimated\s*|unit\s*|lost\s*\/\s*DBR\s*)$/i.test(before)||/(?:小計|小计)$/.test(before))continue;
    let tail=line.slice(match.index+match[0].length);
    let val=moneyAtStart(tail),separate=false;
    if(!val&&/^\s*[:：]?\s*$/.test(tail)&&i+1<lines.length){
     const following=moneyAtStart(lines[i+1]);
     if(following&&!lines[i+1].slice(following.consumed).trim()){val=following;separate=true;}
    }
    if(val)candidates.push({...val,label:match[0],line,index:i,score:weight-(separate?12:0)});
   }
  }
 }
 candidates.sort((a,b)=>b.score-a.score||b.index-a.index);
 const best=candidates[0];
 let amountSource='',rounded=false;
 if(best){fields.amount=Math.round((best.amount+Number.EPSILON)*100)/100;amountSource=best.label;rounded=Math.abs(fields.amount-best.amount)>1e-8;
  const currency=(s)=>{const val=String(s||'').replace(/\s+/g,'').toUpperCase();return ({'HK$':'HKD','US$':'USD','RMB':'CNY','人民幣':'CNY','人民币':'CNY','¥':'CNY','￥':'CNY','€':'EUR','£':'GBP'})[val]||(['HKD','USD','CNY','EUR','JPY','GBP','MOP','SGD','TWD'].includes(val)?val:'');};
  const explicit=currency(best.cur);
  if(explicit)fields.currency=explicit;
  else{const currLine=best.line.match(/HK\s*\$|US\s*\$|\b(?:HKD|USD|CNY|RMB|EUR|GBP|JPY|MOP|SGD|TWD)\b|人民幣|人民币|[¥￥€£]/i),currDoc=joined.match(/\b(?:HKD|USD|CNY|RMB|EUR|GBP|JPY|MOP|SGD|TWD)\b|HK\s*\$|US\s*\$|人民幣|人民币|[¥￥€£]/i);
   const inferred=currency(currLine?.[0]||currDoc?.[0]);if(inferred)fields.currency=inferred;}
 }
 const datePattern=/(?:invoice\s*date|quotation\s*date|發票日期|发票日期|開票日期|开票日期|報價日期|报价日期|\bdate)\s*[:：]?\s*(\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}[-\s]+[A-Za-z]{3,9}[-\s]+\d{4})/ig;
 const dateMatches=[...joined.matchAll(datePattern)];
 const dm=dateMatches.find(m=>!/\b(?:due|delivery|payment|expiry|validity)\s*$/i.test(joined.slice(Math.max(0,m.index-15),m.index)));
 if(dm){
  const x=dm[1];let a=x.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/),y,m,d;
  if(a){[,y,m,d]=a;}else if((a=x.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/))){[,d,m,y]=a;if(y.length===2)y='20'+y;if(+m>12&&+d<=12){[m,d]=[d,m];}}else{const dt=new Date(x.replace(/-/g,' ')+' UTC');if(!isNaN(dt)){y=dt.getUTCFullYear();m=dt.getUTCMonth()+1;d=dt.getUTCDate();}}
  if(y&&+m>=1&&+m<=12&&+d>=1&&+d<=31){const iso=String(y)+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0'),parsed=new Date(iso+'T00:00:00Z');if(!isNaN(parsed)&&parsed.toISOString().slice(0,10)===iso)fields.invoice_date=iso;}
 }
 const project=joined.match(/(?:^project(?:[ \t]*(?:no\.?|name|ref\.?))?|job[ \t]*no\.?|工程(?:編號|名称|名稱)?)[ \t]*[:：][ \t]*([^\n]+)/im);if(project&&project[1].trim()&&!/^(?:attn|page|date|invoice|tel|fax|po\s*no)\s*[:：]/i.test(project[1].trim()))fields.project=project[1].trim().slice(0,140);
 if(!fields.project){
  const row=lines.slice(0,40).find(l=>/^project\s+(?=[A-Z0-9.-]*\d)[A-Z0-9]/i.test(l));
  if(row)fields.project=row.replace(/^project\s+/i,'').trim().slice(0,140);
 }
 return {fields,documentType,amountSource,rounded};
}

async function save(e){e.preventDefault();if(busy||recognizing)return;formErr('');if(!$('invoiceForm').reportValidity())return;if(typeof saveBatchEdit==='function'&&saveBatchEdit())return;const data=Object.fromEntries(fields.map(k=>[k,$(k).value]));data.received_at=new Date(data.received_at+'+08:00').toISOString();const duplicate=records.find(r=>r.id!==editing?.id&&data.invoice_no&&norm(r.company)===norm(data.company)&&norm(r.invoice_no)===norm(data.invoice_no));if(duplicate){formErr('此公司及 Invoice No. 已存在，請核對。');return;}const form=new FormData();form.append('data',JSON.stringify(data));if(selectedFile)form.append('file',selectedFile);setBusy(true);try{await api(editing?'/api/invoices/'+editing.id:'/api/invoices',{method:editing?'PUT':'POST',body:form});setBusy(false);closeEditor();showToast('已儲存發票');await load();}catch(e){formErr(e.message);}finally{setBusy(false);}}
async function remove(){if(!editing||busy||!confirm('確定刪除此發票及原始文件？此操作不能復原。'))return;setBusy(true);try{await api('/api/invoices/'+editing.id,{method:'DELETE'});setBusy(false);closeEditor();showToast('已刪除紀錄');await load();}catch(e){formErr(e.message);}finally{setBusy(false);}}
async function openFile(row){try{const f=await window.InvoiceStorage.attachment(row.id);if(!f)throw Error('找不到附件');const url=URL.createObjectURL(f);const a=document.createElement('a');a.href=url;a.download=row.filename||'invoice.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}catch(e){showToast(e.message);}}
function filePreview(){if(selectedFile){const url=URL.createObjectURL(selectedFile);const a=document.createElement('a');a.href=url;a.download=selectedFile.name||'invoice.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}else if(editing?.filename)openFile(editing);}
function xml(s){return String(s??'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));}
async function exportExcel(){if(!filtered.length)return;try{const {default:JSZip}=await import(asset('assets/zip.mjs'));const zip=new JSZip();const headings=['收件日期及時間 (HKT)','公司','Invoice No.','Invoice Date','工程','公司類別','貨幣','金額','付款狀態','付款日期','備註','原始附件'];const data=[headings,...filtered.map(r=>[hkDisplay(r.received_at),r.company,r.invoice_no,r.invoice_date,r.project,r.category,r.currency,r.amount_cents/100,r.status==='paid'?'已付款':'未付款',r.paid_date,r.notes,r.filename])];const cells=data.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{const ref=String.fromCharCode(65+j)+(i+1);return typeof v==='number'?'<c r="'+ref+'" s="2"><v>'+v+'</v></c>':'<c r="'+ref+'" t="inlineStr"'+(i===0?' s="1"':'')+'><is><t xml:space="preserve">'+xml(v)+'</t></is></c>';}).join('')+'</row>').join('');
zip.file('[Content_Types].xml','<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
zip.file('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
zip.file('xl/workbook.xml','<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Invoice Register" sheetId="1" r:id="rId1"/></sheets></workbook>');
zip.file('xl/_rels/workbook.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
zip.file('xl/styles.xml','<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF132B3D"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
zip.file('xl/worksheets/sheet1.xml','<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+[25,36,22,18,23,20,13,18,16,18,42,40].map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols><sheetData>'+cells+'</sheetData><autoFilter ref="A1:L'+data.length+'"/></worksheet>');
const blob=await zip.generateAsync({type:'blob',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='Invoice_Register_'+today()+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);showToast('Excel 已匯出（目前篩選結果）');}catch(e){showToast('未能匯出 Excel：'+e.message);}}
$('newBtn').onclick=()=>openEditor();$('emptyAdd').onclick=()=>openEditor();$('uploadBtn').onclick=()=>clickFile();$('cameraBtn').onclick=()=>clickFile(false,true);$('changeFile').onclick=()=>clickFile(true);$('viewFile').onclick=filePreview;$('closeEditor').onclick=closeEditor;$('cancelBtn').onclick=closeEditor;$('invoiceForm').onsubmit=save;$('deleteBtn').onclick=remove;$('exportBtn').onclick=exportExcel;
$('editor').addEventListener('cancel',e=>{e.preventDefault();closeEditor();});$('status').onchange=()=>{const paid=$('status').value==='paid';$('paid_date').disabled=!paid;if(paid&&!$('paid_date').value)$('paid_date').value=today();if(!paid)$('paid_date').value='';};
for(const input of [$('uploadInput'),$('cameraInput')])input.onchange=()=>acceptFile(input.files?.[0],input.dataset.inEditor==='true');
for(const id of ['search','projectFilter','monthFilter','statusFilter'])$(id).addEventListener(id==='search'?'input':'change',render);
$('resetFilters').onclick=()=>{for(const id of ['search','projectFilter','monthFilter','statusFilter'])$(id).value='';render();};
document.addEventListener('click',e=>{const b=e.target.closest('[data-edit],[data-file]');if(!b)return;const r=records.find(r=>r.id===(b.dataset.edit||b.dataset.file));if(r){if(b.dataset.edit)openEditor(r);else openFile(r);}});
$('drop').addEventListener('dragover',e=>{e.preventDefault();$('drop').classList.add('drag');});$('drop').addEventListener('dragleave',()=>$('drop').classList.remove('drag'));$('drop').addEventListener('drop',e=>{e.preventDefault();$('drop').classList.remove('drag');const files=[...e.dataTransfer.files];if(files.length>1&&typeof startBatch==='function')startBatch(files);else acceptFile(files[0]);});
$('sampleBtn').onclick=async()=>{try{const r=await fetch(asset('sample.pdf'));if(!r.ok)throw Error('範例無法下載');acceptFile(new File([await r.blob()],'SAMPLE-invoice.pdf',{type:'application/pdf'}));showToast('已載入測試文件；示例不會自動儲存');}catch(e){showToast(e.message);}};
$('backupBtn').onclick=async()=>{try{$('backupBtn').disabled=true;const data=await window.InvoiceStorage.backup();const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));a.download='Invoice_Register_Backup_'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);showToast('已匯出本機備份（包括附件）');}catch(e){showToast(e.message);}finally{$('backupBtn').disabled=false;}};
$('restoreBtn').onclick=()=>{$('restoreInput').value='';$('restoreInput').click();};
$('restoreInput').onchange=async()=>{const f=$('restoreInput').files?.[0];if(!f)return;try{if(f.size>200*1024*1024)throw Error('備份檔超過 200 MB');const data=JSON.parse(await f.text());if(!confirm('將備份中的紀錄加入目前裝置？重複文件及發票會略過，不會覆蓋現有資料。'))return;const result=await window.InvoiceStorage.restore(data);await load();showToast('已匯入 '+result.added+' 張，略過 '+result.skipped+' 張');}catch(e){showToast('匯入失敗：'+e.message);}};
async function checkForUpdate(){
 const button=$('checkUpdateBtn'),current=document.querySelector('meta[name="app-version"]')?.content||'1.0.0';
 button.disabled=true;button.textContent='Checking…';
 try{
  const url=new URL('version.json',baseURL);url.searchParams.set('t',String(Date.now()));
  const res=await fetch(url.href,{cache:'no-store'});if(!res.ok)throw Error('暫時未能讀取版本資訊');
  const remote=await res.json();if(!/^\d+\.\d+\.\d+$/.test(remote.version))throw Error('版本資訊格式不正確');
  if(remote.version===current){showToast('已是最新版本 V'+current+' · '+(remote.updated_hkt||''));}
  else if(!busy&&!recognizing&&!$('editor').open&&!$('batchDialog').open){
   const target=new URL(location.href);target.searchParams.set('v',remote.version);target.searchParams.set('updated',String(Date.now()));showToast('發現 V'+remote.version+'，正在更新…');location.replace(target.href);
  }else showToast('發現新版本，請先儲存或關閉發票，再檢查更新。');
 }catch(e){showToast('未能檢查更新：'+(e.message||'請檢查網絡連線'));}
 finally{button.disabled=false;button.textContent='Check Update';}
}
$('checkUpdateBtn').onclick=checkForUpdate;
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!$('editor').open)load();});render();load();
