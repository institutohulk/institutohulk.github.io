/* Instituto Hulk | módulo visual para pagamento via Pix.
   Credenciais ficam exclusivamente no servidor, nunca neste arquivo ou no HTML.
   Nenhuma cobrança é criada diretamente pelo navegador.
*/
(() => {
  'use strict';
  const API = 'https://instituto-hulk-api.vanderleidalimpeza.workers.dev/api/doacoes';
  const root = document.querySelector('#doacoes.donation-v55');
  if (!root) return;
  const $ = selector => root.querySelector(selector);
  const radios = [...root.querySelectorAll('input[name="valor"]')];
  const form = $('#doacao-form');
  const custom = $('#doacao-personalizada');
  const submit = $('#doacao-pagar');
  const total = $('#doacao-valor-resumo');
  const frequencyLabel = $('#doacao-tipo-resumo');
  const recurrence = $('#doacao-recorrencia');
  const availability = $('#doacao-disponibilidade');
  const error = $('#doacao-erro');
  const nameInput = $('#doacao-nome');
  const nameLabel = $('#doacao-nome-label');
  const cpfContainer = $('#doacao-cpf-container');
  const identityHelp = $('#doacao-identificacao-ajuda');
  const identityFields = $('#doacao-identificacao-campos');
  const publicConsent = $('#doacao-divulgar-nome');
  const payment = $('#doacao-pagamento');
  const qr = $('#doacao-qr');
  const code = $('#doacao-codigo');
  const paymentTitle = $('#doacao-pagamento-titulo');
  const paymentMessage = $('#doacao-pagamento-mensagem');
  const paymentStatus = $('#doacao-pagamento-status');
  const money = new Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL'});
  let live = false;
  let monthlyEnabled = false;
  let polling = null;
  let lastRequestId = null;
  let lastFingerprint = '';

  function centsFromBR(text) {
    const s = String(text || '').trim();
    if (!s) return null;
    if (!/^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$/.test(s)) return NaN;
    return Math.round(Number(s.replace(/\./g,'').replace(',','.')) * 100);
  }
  function amount() {
    const typed = centsFromBR(custom.value);
    if (typed !== null) return typed;
    return Number($('input[name="valor"]:checked')?.value || 0) * 100;
  }
  function freq() {return $('input[name="frequencia"]:checked')?.value || 'unica';}
  function validCPF(text) {
    const d = String(text || '').replace(/\D/g,'');
    if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
    for (let k=9;k<=10;k++) {
      const total = [...d.slice(0,k)].reduce((s,n,i)=>s+Number(n)*(k+1-i),0);
      const digit = (total * 10) % 11;
      if (Number(d[k]) !== (digit === 10 ? 0 : digit)) return false;
    }
    return true;
  }
  function validate() {
    const val = amount();
    const validVal = Number.isSafeInteger(val) && val >= 100 && val <= 5000000;
    if (!validVal) return 'Digite um valor entre R$ 1,00 e R$ 50.000,00.';
    if (freq()==='mensal') {
      if (!monthlyEnabled) return 'A contribuição mensal ainda não está disponível. Escolha a opção de doação única.';
      if (nameInput.value.trim().length < 3) return 'Informe o nome completo do titular.';
      if (!validCPF($('#doacao-cpf').value)) return 'Informe um CPF válido para autorizar a contribuição mensal.';
    }
    return '';
  }
  function render() {
    const monthly = freq()==='mensal';
    cpfContainer.hidden = !monthly;
    identityFields.classList.toggle('donation-v55__payer-fields--single', !monthly);
    nameLabel.textContent = monthly ? 'Nome completo do titular' : 'Seu nome (opcional)';
    nameInput.placeholder = monthly ? 'Como consta no documento' : 'Como prefere ser identificado';
    nameInput.required = monthly;
    identityHelp.textContent = monthly
      ? 'Para uma contribuição mensal, informe o nome e o CPF do titular. Seu banco solicitará a autorização do Pix Automático.'
      : 'Se quiser, informe seu nome. Para uma doação única, você pode deixar este campo em branco.';
    if (!nameInput.value.trim()) publicConsent.checked = false;
    publicConsent.disabled = !nameInput.value.trim();
    recurrence.hidden = !monthly;
    frequencyLabel.textContent = monthly ? 'Doação mensal' : 'Doação única';
    const val = amount();
    total.textContent = Number.isSafeInteger(val) && val >= 0 ? money.format(val/100) : '—';
    const message = validate();
    const full = Boolean(custom.value.trim()) || monthly;
    error.hidden = !(message && full);
    error.textContent = error.hidden ? '' : message;
    custom.setAttribute('aria-invalid',String(Boolean(message && custom.value.trim())));
    submit.disabled = !live || Boolean(message);
    availability.textContent = !live
      ? 'As doações via Pix estarão disponíveis em breve.'
      : message ? message : (monthly
          ? 'No banco, autorize a cobrança inicial e as contribuições mensais seguintes.'
          : 'Ao continuar, você receberá as instruções para pagamento via Pix.');
  }
  function invalidateAttempt() {
    lastRequestId = null;
    lastFingerprint = '';
    if (polling) clearInterval(polling);
    polling = null;
    payment.hidden = true;
  }
  radios.forEach(el => el.addEventListener('change', () => {custom.value='';invalidateAttempt();render();}));
  root.querySelectorAll('input[name="frequencia"]').forEach(el=>el.addEventListener('change',()=>{invalidateAttempt();render();}));
  custom.addEventListener('input',()=>{
    if (custom.value.trim()) radios.forEach(el=>{el.checked=false});
    else {const defaultRadio=radios.find(el=>el.value==='50');if(defaultRadio)defaultRadio.checked=true;}
    invalidateAttempt();render();
  });
  ['#doacao-nome','#doacao-cpf'].forEach(s=>$(s).addEventListener('input',()=>{invalidateAttempt();render();}));
  publicConsent.addEventListener('change', invalidateAttempt);
  $('#doacao-copiar').addEventListener('click',async()=>{
    try {await navigator.clipboard.writeText(code.value);$('#doacao-copiar').textContent='Código copiado';}
    catch {code.focus();code.select();$('#doacao-copiar').textContent='Selecione o código para copiar';}
  });

  async function getJson(url, options, timeoutMs=16000){
    const ctl=new AbortController();
    const t=setTimeout(()=>ctl.abort(),timeoutMs);
    try{
      const response=await fetch(API+url, {credentials:'omit',mode:'cors',referrerPolicy:'no-referrer',headers:{Accept:'application/json',...(options?.headers||{})},...options,signal:ctl.signal});
      const data=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(data.message||`Serviço indisponível (${response.status})`);
      return data;
    } finally {clearTimeout(t);}
  }
  async function refreshStatus(kind,id,token){
    try{
      const state=await getJson(`/status?tipo=${encodeURIComponent(kind)}&id=${encodeURIComponent(id)}&token=${encodeURIComponent(token)}`);
      if (state.status==='paid') {paymentStatus.textContent='Pagamento confirmado. Obrigado pela contribuição!';if(polling)clearInterval(polling);}
      else if(state.status==='authorized') {paymentStatus.textContent='Pix Automático autorizado. A primeira contribuição pode levar alguns instantes para ser confirmada.';if(polling)clearInterval(polling);}
      else if(['cancelled','expired','rejected','failed'].includes(state.status)){paymentStatus.textContent='Cobrança não concluída ('+state.status+').';if(polling)clearInterval(polling);}
      else {paymentStatus.textContent='Aguardando confirmação do banco. Se já pagou, a atualização pode levar alguns instantes.';}
    } catch {paymentStatus.textContent='Não foi possível consultar o status neste momento; verifique com o banco antes de tentar novamente.';}
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (!live || validate()) {render();return;}
    const value=amount(),frequency=freq();
    const cpf = frequency==='mensal' ? $('#doacao-cpf').value.replace(/\D/g,'') : '';
    const name = nameInput.value.trim();
    const fingerprint=[value,frequency,cpf,name,publicConsent.checked].join('|');
    if(lastFingerprint!==fingerprint){lastRequestId=crypto.randomUUID();lastFingerprint=fingerprint;}
    const backup=submit.innerHTML;
    submit.disabled=true;
    submit.textContent='Gerando pagamento…';
    availability.textContent='Preparando as instruções para pagamento via Pix.';
    try {
      const data=await getJson('/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({valorCentavos:value,frequencia:frequency,requestId:lastRequestId,anonima:!publicConsent.checked,nome:name,cpf,divulgacaoAutorizada:publicConsent.checked})},22000);
      if(!data.id || !data.statusToken || !['unica','mensal','mensal_fallback_unica'].includes(data.tipo))throw new Error('Resposta de pagamento inválida.');
      if (!data.codigo && !['authorized','paid','fallback_paid'].includes(data.status)) throw new Error('Não foi possível obter o código Pix.');
      code.value=data.codigo || '';
      root.querySelector('.donation-v55__copy').hidden = !data.codigo;
      qr.hidden=true;
      qr.removeAttribute('src');
      if(typeof data.qrBase64==='string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(data.qrBase64) && data.qrBase64.length<300000){qr.src=data.qrBase64;qr.hidden=false;}
      paymentTitle.textContent = ['paid','fallback_paid'].includes(data.status) ? 'Contribuição recebida' : data.tipo==='mensal' ? 'Autorize a doação mensal no banco' : 'Conclua sua contribuição';
      paymentMessage.textContent = data.tipo==='mensal_fallback_unica'
        ? 'ATENÇÃO: este Pix vale apenas como doação única. Nenhuma contribuição mensal foi ativada. O banco não realizará cobranças automáticas.'
        : data.tipo==='mensal' ? 'Este Pix autoriza uma doação mensal no banco e pode cobrar a primeira parcela agora. Confira o valor e a recorrência antes de confirmar.'
          : 'Use o QR Code ou o código no aplicativo do seu banco para concluir a contribuição.';
      paymentStatus.textContent=data.status==='authorized' ? 'Pix Automático já autorizado.'
        : ['paid','fallback_paid'].includes(data.status) ? 'Pagamento já confirmado.'
        : 'Aguardando confirmação do banco.';
      $('#doacao-copiar').textContent='Copiar código';
      payment.hidden=false;
      payment.scrollIntoView({behavior:'smooth',block:'nearest'});
      if(polling)clearInterval(polling);
      const statusKind = data.tipo;
      polling=setInterval(()=>refreshStatus(statusKind,data.id,data.statusToken),9000);
      await refreshStatus(statusKind,data.id,data.statusToken);
    } catch (err){availability.textContent=err.name==='AbortError'?'O pagamento demorou a responder. Confira antes de tentar novamente.':'Não foi possível gerar o pagamento. '+(err.message||'');}
    finally{submit.innerHTML=backup;render();}
  });
  getJson('/config').then(cfg=>{
    live=cfg.habilitado===true;
    monthlyEnabled=cfg.mensalHabilitado===true;
    // A opção 'Todo mês' continua visível. A criação só é liberada quando o servidor confirma Pix Automático.
    render();
  }).catch(()=>{live=false;monthlyEnabled=false;render()});
  render();
})();
