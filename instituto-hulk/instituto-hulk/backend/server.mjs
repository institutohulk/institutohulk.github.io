/**
 * Integração Atenas Pay — servidor de referência para Instituto Hulk.
 * Node.js 20+ e nenhuma dependência externa. NÃO hospede em frontend público.
 * HTTPS e reverse proxy são necessários em produção. Não armazena credenciais
 * ou informações pessoais do doador. Antes de produção, adicione persistência,
 * auditoria e rate limiting no proxy (detalhes no README).
 */
import http from 'node:http';
import crypto from 'node:crypto';
import {URL} from 'node:url';

const PORT = Number(process.env.PORT || 3300);
const HOST = process.env.HOST || '127.0.0.1';
const BASE = process.env.ATENAS_BASE_URL || 'https://atenaspay.com.br';
const API_KEY = process.env.ATENAS_API_KEY || '';
const WEBHOOK_SECRET = process.env.ATENAS_WEBHOOK_SECRET || '';
const ENABLED = process.env.ATENAS_ENABLED === 'true' && Boolean(API_KEY) && Boolean(WEBHOOK_SECRET);
const MONTHLY_ENABLED = ENABLED && process.env.ATENAS_MONTHLY_ENABLED === 'true';
const WEBHOOK_URL = process.env.ATENAS_WEBHOOK_URL || '';
// Configure com o endereço público do backend HTTPS (ex.: https://site.exemplo/api/doacoes/webhook).
const blocked = new Map();

function json(res,status,body){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'});res.end(JSON.stringify(body));}
function isUUID(v){return typeof v==='string' && /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(v);}
function validCPF(value){
  const d=String(value||'').replace(/\D/g,'');
  if(d.length!==11||/^(\d)\1{10}$/.test(d))return false;
  for(let k=9;k<=10;k++){
    const sum=[...d.slice(0,k)].reduce((s,n,i)=>s+Number(n)*(k+1-i),0);
    const digit=(sum*10)%11;
    if(Number(d[k])!==(digit===10?0:digit))return false;
  }
  return true;
}
async function requestJSON(req,maxBytes=8192){
  let size=0;const buffers=[];
  for await(const b of req){size+=b.length;if(size>maxBytes)throw Object.assign(new Error('Requisição acima do limite'),{status:413});buffers.push(b);}
  const raw=Buffer.concat(buffers);
  let value;
  try{value=JSON.parse(raw.toString('utf8'));}catch{throw Object.assign(new Error('JSON inválido'),{status:400});}
  return {value,raw};
}
function sameOrigin(req){
  const origin=req.headers.origin;
  if(!origin)return true; // A implantação deve exigir Origin/Referer via proxy ou CSRF token.
  try{return new URL(origin).host===req.headers.host;}catch{return false;}
}
function limited(req){
  const address=req.socket.remoteAddress || 'unknown';
  const now=Date.now();
  const data=blocked.get(address) || {since:now,count:0};
  if(now-data.since>60000){data.since=now;data.count=0;}
  data.count++;blocked.set(address,data);
  return data.count>8;
}
async function atenas(path,method='GET',body){
  // BASE fixada pelo administrador, nunca fornecida pelo visitante.
  if(!BASE.startsWith('https://'))throw Error('URL segura da Atenas Pay não configurada.');
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),14000);
  try{
    const resp=await fetch(new URL(path,BASE),{
      method,headers:{'x-api-key':API_KEY,'content-type':'application/json','accept':'application/json'},
      body:body?JSON.stringify(body):undefined,signal:controller.signal
    });
    const parsed=await resp.json().catch(()=>({}));
    if(!resp.ok){
      // Não repasse dados internos da conta ou detalhes de erro do gateway ao cliente.
      const error=new Error(`Falha Atenas Pay HTTP ${resp.status}`);error.status=502;throw error;
    }
    return parsed;
  } finally {clearTimeout(timeout);}
}
function validatedAmount(value){return Number.isSafeInteger(value)&&value>=100&&value<=5000000;}
function verifyWebhook(req,raw){
  if(!WEBHOOK_SECRET)return false;
  const hdr=String(req.headers['x-webhook-signature']||'');
  const match=hdr.match(/(?:^|,)t=(\d+),v1=([a-f\d]{64})(?:$|,)/i);
  if(!match)return false;
  const timestamp=Number(match[1]);
  if(!Number.isSafeInteger(timestamp)||Math.abs(Date.now()/1000-timestamp)>300)return false;
  const given=Buffer.from(match[2],'hex');
  const expected=crypto.createHmac('sha256',WEBHOOK_SECRET).update(`${timestamp}.`).update(raw).digest();
  return given.length===expected.length&&crypto.timingSafeEqual(given,expected);
}
function safeId(text){return typeof text==='string'&&/^[a-zA-Z0-9:_-]{1,255}$/.test(text)}
function makeOrderId(requestId){return `doacao-${requestId}`;}

const server=http.createServer(async(req,res)=>{
  let u;
  try{u=new URL(req.url,'http://localhost');}
  catch{return json(res,400,{message:'Endereço inválido.'});}
  if(req.method==='GET'&&u.pathname==='/api/doacoes/config'){
    return json(res,200,{habilitado:ENABLED,mensalHabilitado:MONTHLY_ENABLED});
  }
  if(!u.pathname.startsWith('/api/doacoes/'))return json(res,404,{message:'Rota não encontrada.'});
  if(!ENABLED)return json(res,503,{message:'As doações via Pix ainda não estão disponíveis.'});
  if(req.method==='POST'&&!sameOrigin(req))return json(res,403,{message:'Origem inválida.'});
  try{
    if(req.method==='POST'&&u.pathname==='/api/doacoes/checkout'){
      if(limited(req))return json(res,429,{message:'Muitas solicitações. Tente novamente em alguns minutos.'});
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return json(res,415,{message:'Formato inválido.'});
      const {value:body}=await requestJSON(req);
      const {valorCentavos:amount,frequencia:frequency,requestId}=body;
      if(!validatedAmount(amount)||!['unica','mensal'].includes(frequency)||!isUUID(requestId))return json(res,400,{message:'Dados de contribuição inválidos.'});
      const reais=amount/100;
      const external_id=makeOrderId(requestId);
      if(frequency==='mensal'){
        if(!MONTHLY_ENABLED)return json(res,403,{message:'A contribuição mensal ainda não está disponível.'});
        const name=String(body.nome||'').trim().slice(0,120);
        const document=String(body.cpf||'').replace(/\D/g,'');
        if(name.length<3||!validCPF(document))return json(res,400,{message:'Nome ou CPF inválidos.'});
        const payload={external_id,customer:{name,document},description:'Doação mensal Instituto Hulk',amount:reais,periodicity:'MONTHLY',retry:false,first_payment:{amount:reais}};
        if(WEBHOOK_URL)payload.webhook_url=WEBHOOK_URL;
        const resp=await atenas('/api/pix-automatico/subscriptions','POST',payload);
        const fallback=resp.fallback==='pix'&&resp.charge;
        const obj=fallback?resp.charge:resp.subscription;
        const code=fallback?obj?.pix_copia_cola:obj?.copy_paste;
        if(!obj?.id||typeof code!=='string')throw Object.assign(new Error('Resposta da Atenas Pay incompleta'),{status:502});
        return json(res,200,{tipo:fallback?'mensal_fallback_unica':'mensal',id:obj.id,codigo:code,qrBase64:fallback?obj.qr_code_base64||null:null,expiresAt:obj.expires_at||null});
      }
      const payload={amount:reais,external_id,description:'Doação Instituto Hulk',expiration:1800};
      if(WEBHOOK_URL)payload.webhook_url=WEBHOOK_URL;
      const resp=await atenas('/api/pix/create','POST',payload);
      const tx=resp.transaction;
      if(!tx?.id||typeof tx.pix_copia_cola!=='string')throw Object.assign(new Error('Resposta da Atenas Pay incompleta'),{status:502});
      return json(res,200,{tipo:'unica',id:tx.id,codigo:tx.pix_copia_cola,qrBase64:tx.qr_code_base64||null,expiresAt:tx.expires_at||null});
    }
    if(req.method==='GET'&&u.pathname==='/api/doacoes/status'){
      const kind=u.searchParams.get('tipo'),id=u.searchParams.get('id');
      if(!['unica','mensal'].includes(kind)||!safeId(id))return json(res,400,{message:'Consulta inválida.'});
      const path=kind==='mensal'?`/api/pix-automatico/subscriptions/${encodeURIComponent(id)}`:`/api/pix/${encodeURIComponent(id)}`;
      const resp=await atenas(path);
      const value=kind==='mensal'?resp.subscription:resp;
      const status=value?.status;
      if(!status)return json(res,502,{message:'Status indisponível.'});
      return json(res,200,{status});
    }
    if(req.method==='POST'&&u.pathname==='/api/doacoes/webhook'){
      const {value:body,raw}=await requestJSON(req,65536);
      if(!verifyWebhook(req,raw))return json(res,401,{message:'Assinatura inválida.'});
      // Obrigatório em produção: persistir event_id, verificar o ID na API e
      // atualizar um banco de doações de forma idempotente. Nunca confiar em
      // evento sem HMAC validado. O endpoint aceita o evento sem registrar dados.
      if(typeof body.event!=='string')return json(res,400,{message:'Evento inválido.'});
      return json(res,200,{ok:true});
    }
    return json(res,404,{message:'Rota não encontrada.'});
  }catch(error){
    if(process.env.NODE_ENV!=='production')console.error('[Atenas Pay]',error.message);
    return json(res,error.status||502,{message:error.status===400?'Solicitação inválida.':'Não foi possível processar o pagamento. Tente novamente.'});
  }
});
server.listen(PORT,HOST,()=>console.log(`Backend de doações na porta ${PORT}. Pagamentos ${ENABLED?'configurados':'desativados'}.`));
