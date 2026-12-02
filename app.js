'use strict';
// Simulador: Ligar → POST → BIOS (opcional) → Boot → Instalação → Reinício → OOBE → Desktop.
// Cada tela é uma função que chama screen(); a navegação é só uma função chamando a próxima.

const $app = document.getElementById('app');
const $ = id => document.getElementById(id);
const on = (id, fn) => $(id) && $(id).addEventListener('click', fn);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const clone = o => JSON.parse(JSON.stringify(o));
let keyHandler = null, timers = [];

function screen(html, onKey) {
  timers.forEach(clearTimeout); timers = [];
  $app.innerHTML = html;
  keyHandler = onKey || null;
}
function after(ms, fn) { timers.push(setTimeout(fn, ms)); }
document.addEventListener('keydown', e => keyHandler && keyHandler(e));
// Enter aciona o botão principal (#next), a não ser que um botão já esteja focado (o navegador clica nele sozinho).
const enterClicks = id => e => {
  if (e.key !== 'Enter' || document.activeElement?.tagName === 'BUTTON') return;
  const b = $(id); if (b && !b.disabled) b.click();
};
// Conta de 0 a 100, chamando step(p) a cada stepMs.
function count(stepMs, step, done) {
  let p = 0;
  const t = () => { step(p); if (p >= 100) return done(); p++; after(stepMs, t); };
  t();
}
const winLogo = (cls = '') => `<div class="winlogo ${cls}"><i></i><i></i><i></i><i></i></div>`;
const spinner = (cls = '') => `<div class="spinner ${cls}">${'<i></i>'.repeat(5)}</div>`;

// ---------------- Estado da máquina ----------------
const DEVICES = {
  usb11: () => 'UEFI: Kingston DataTraveler 3.0 (Windows 11)',
  usb10: () => 'UEFI: SanDisk Cruzer Blade (Windows 10)',
  usbubu: () => 'UEFI: Sony MicroVault (Ubuntu 24.04 LTS)',
  hdd: () => state.os ? `${state.os === 'ubuntu' ? 'ubuntu' : 'Windows Boot Manager'} (Samsung SSD 860 EVO)` : 'SATA0: Samsung SSD 860 EVO 500GB',
  net: () => 'UEFI: PXE IPv4 Intel(R) Ethernet I219-V',
};
// Padrão de fábrica: disco primeiro e Secure Boot desligado, para o aluno precisar entrar no BIOS.
const DEFAULTS = { sata: 'AHCI', vtx: 'Enabled', fastBoot: 'Disabled', secureBoot: 'Disabled', tpm: 'Enabled', bootOrder: ['hdd', 'net', 'usb11', 'usb10', 'usbubu'] };
const DISK_MB = 476940;
// os: null | 'win10' | 'win11' | 'ubuntu' — o que está instalado no disco.
const state = { cfg: clone(DEFAULTS), parts: [], os: null, oobeDone: false, online: false, user: null, setup: {} };

function bootAction(dev, os) {
  if (dev === 'usb10' || dev === 'usb11') return 'winusb';
  if (dev === 'usbubu') return 'ubuntuusb';
  if (dev === 'hdd') return !os ? 'skip' : os === 'ubuntu' ? 'ubuntu' : 'windows';
  if (dev === 'net') return 'pxe';
  return 'skip';
}
// O instalador (Windows ou Ubuntu) registra seu boot loader e o coloca em 1º na ordem UEFI.
function hddFirst() { const o = state.cfg.bootOrder; o.splice(o.indexOf('hdd'), 1); o.unshift('hdd'); }
function clockTick(id) {
  const d = new Date();
  if (!$(id)) return;
  $(id).innerHTML = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + '<br>' + d.toLocaleDateString('pt-BR');
  after(1000, () => clockTick(id));
}
// Primeira instalação UEFI: Recuperação + Sistema (EFI) + MSR, depois a Primária com o resto.
function makeParts(parts, mb) {
  if (!parts.length) {
    parts.push({ label: 'Recuperação', mb: 529, type: 'Recuperação' }, { label: 'Sistema', mb: 100, type: 'Sistema' }, { label: '', mb: 16, type: 'MSR (Reservado)' });
    mb -= 645;
  }
  if (mb > 0) parts.push({ label: '', mb, type: 'Primária' });
}
// shortcut: a partição excluída some da lista e o espaço volta como um único bloco não alocado no fim do disco.
function diskRows() {
  const free = DISK_MB - state.parts.reduce((s, x) => s + x.mb, 0);
  const rows = state.parts.map((x, i) => ({ id: 'p' + i, name: `Unidade 0 Partição ${i + 1}${x.label ? ': ' + x.label : ''}`, total: x.mb, free: x.mb, type: x.type }));
  if (free > 0) rows.push({ id: 'u', name: 'Espaço Não Alocado na Unidade 0', total: free, free, type: '' });
  return rows;
}
const fmt = mb => mb >= 1024 ? (mb / 1024).toFixed(1).replace('.', ',') + ' GB' : mb + ' MB';

// Autoverificação (veja o console do navegador).
console.assert(bootAction('hdd', null) === 'skip' && bootAction('hdd', 'win10') === 'windows' && bootAction('hdd', 'ubuntu') === 'ubuntu'
  && bootAction('usb10', null) === 'winusb' && bootAction('usbubu', 'win11') === 'ubuntuusb' && bootAction('net', null) === 'pxe', 'bootAction');
{ const t = []; makeParts(t, DISK_MB); console.assert(t.length === 4 && t.reduce((s, x) => s + x.mb, 0) === DISK_MB, 'makeParts'); }

// ---------------- Ligar / POST / Boot ----------------
function power() {
  screen(`<div class="power" id="pw"><div>⏻</div><p>Clique ou pressione qualquer tecla para ligar o computador</p>
    <small>Há 3 pendrives conectados: Windows 10, Windows 11 e Ubuntu. Escolha um e instale o sistema.<br>
    Na tela de inicialização: <b>DEL</b> ou <b>F2</b> abre o BIOS/UEFI, <b>F12</b> abre o menu de boot.</small></div>`, post);
  on('pw', post);
}

function post() {
  const c = state.cfg;
  screen(`<div class="post"><div class="post-logo">SimBIOS</div>
<pre>SimBIOS UEFI Firmware  Version 2.20.1271
CPU : Intel(R) Core(TM) i5-10400 CPU @ 2.90GHz
Memory Test : 16384MB OK
SATA Mode : ${c.sata}
SATA Port 0 : Samsung SSD 860 EVO 500GB
USB Device(s): 1 Keyboard, 1 Mouse, 3 Mass Storage</pre>
<div class="post-bottom">Press <b>DEL</b> or <b>F2</b> to enter SETUP, <b>F12</b> for Boot Menu</div></div>`, e => {
    if (e.key === 'Delete' || e.key === 'F2') { e.preventDefault(); bios(); }
    if (e.key === 'F12') { e.preventDefault(); bootMenu(); }
  });
  after(c.fastBoot === 'Enabled' ? 1500 : 4000, () => bootSeq(0));
}

// Menu de boot único (F12): escolhe o dispositivo só desta vez, sem mudar a ordem salva.
function bootMenu() {
  const devs = [...state.cfg.bootOrder], opts = [...devs.map(d => DEVICES[d]()), 'Enter Setup'];
  let sel = 0;
  const render = () => {
    $app.innerHTML = `<div class="bios" style="background:#000"><div class="b-pop"><div class="b-box"><h4>Please select boot device:</h4>
      ${opts.map((o, i) => `<div class="opt${i === sel ? ' sel' : ''}">${o}</div>`).join('')}
      <p style="margin-top:12px;border-top:1px solid #fff">↑ and ↓ to move selection<br>ENTER to select boot device<br>ESC to boot using defaults</p></div></div></div>`;
  };
  screen('', e => {
    e.preventDefault();
    const n = opts.length;
    if (e.key === 'ArrowUp') sel = (sel + n - 1) % n;
    else if (e.key === 'ArrowDown') sel = (sel + 1) % n;
    else if (e.key === 'Enter') return sel === devs.length ? bios() : bootSeq(0, [devs[sel]]);
    else if (e.key === 'Escape') return bootSeq(0);
    render();
  });
  render();
}

function bootSeq(i, order = state.cfg.bootOrder) {
  const dev = order[i];
  if (!dev) return noDevice();
  const next = () => bootSeq(i + 1, order);
  switch (bootAction(dev, state.os)) {
    case 'winusb': state.setup.ver = dev === 'usb10' ? 10 : 11; return usbPrompt(next);
    case 'ubuntuusb': return grubLive(next);
    case 'ubuntu': return ubuntuBoot();
    case 'windows': return windowsBoot();
    case 'pxe': return pxeFail(next);
    default: return next();
  }
}

function usbPrompt(next) {
  const msg = 'Press any key to boot from CD or DVD';
  screen(`<div class="term" id="p">${msg}</div>`, e => { e.preventDefault(); setupLoading(); });
  let dots = '';
  const tick = n => { if (!n) return next(); dots += '.'; $('p').textContent = msg + dots; after(1000, () => tick(n - 1)); };
  after(800, () => tick(5));
}

function pxeFail(next) {
  screen(`<div class="term" id="t">&gt;&gt;Start PXE over IPv4.</div>`);
  after(2500, () => { $('t').textContent += '\n  PXE-E18: Server response timeout.'; after(1500, next); });
}

function noDevice() {
  screen(`<div class="term blink">Reboot and Select proper Boot device\nor Insert Boot Media in selected Boot device and press a key</div>`, post);
}

// ---------------- BIOS ----------------
const TABS = ['Main', 'Advanced', 'Boot', 'Security', 'Save & Exit'];
const selectable = it => it.key || it.boot !== undefined || it.act;

function biosItems(tab, d) {
  const T = (label, key, opts, help) => ({ label, key, opts, help, value: d[key] });
  const OFF_ON = ['Disabled', 'Enabled'];
  switch (tab) {
    case 0: return [
      { label: 'BIOS Vendor', value: 'SimBIOS' }, { label: 'Version', value: '2.20.1271' }, { label: 'Boot Mode', value: 'UEFI' },
      { label: 'Processor', value: 'Intel Core i5-10400 @ 2.90GHz' }, { label: 'Total Memory', value: '16384 MB' },
      { label: 'System Date', value: new Date().toLocaleDateString('en-US') },
      { label: 'System Time', value: new Date().toLocaleTimeString('en-GB') }];
    case 1: return [
      T('SATA Mode Selection', 'sata', ['AHCI', 'RAID'], 'Modo do controlador SATA. Em RAID o instalador do Windows não enxerga o disco sem um driver.'),
      T('Intel Virtualization Technology', 'vtx', OFF_ON, 'Ativa a virtualização de hardware (VT-x).')];
    case 2: return [
      T('Fast Boot', 'fastBoot', OFF_ON, 'Reduz o tempo de POST (a janela para apertar DEL/F2 fica menor).'),
      ...d.bootOrder.map((dev, i) => ({ label: `Boot Option #${i + 1}`, value: DEVICES[dev](), boot: i,
        help: 'Ordem de prioridade de boot. Enter escolhe o dispositivo; +/- move para cima/baixo.' }))];
    case 3: return [
      T('Secure Boot', 'secureBoot', OFF_ON, 'Inicialização segura UEFI. Exigida pelo Windows 11.'),
      T('TPM 2.0 Device (fTPM)', 'tpm', OFF_ON, 'Módulo de plataforma confiável. Exigido pelo Windows 11.'),
      { label: 'Administrator Password', value: 'Not Installed' }];
    default: return [
      { label: 'Save Changes and Reset', act: 'save', help: 'Salva as alterações e reinicia o computador.' },
      { label: 'Discard Changes and Exit', act: 'discard', help: 'Sai sem salvar as alterações.' },
      { label: 'Restore Defaults', act: 'defaults', help: 'Carrega os valores padrão de fábrica.' },
      { header: 'Boot Override' },
      ...d.bootOrder.map(dev => ({ label: DEVICES[dev](), act: 'override', dev, help: 'Inicia agora por este dispositivo (alterações não salvas são descartadas).' }))];
  }
}

function bios() {
  const b = { tab: 0, sel: 0, d: clone(state.cfg), popup: null, dialog: null };
  const DLG = {
    save: () => ({ title: 'Save & Exit Setup', text: 'Save configuration and exit?', sel: 0, yes: () => { state.cfg = b.d; post(); } }),
    discard: () => ({ title: 'Exit Without Saving', text: 'Quit without saving?', sel: 0, yes: post }),
    defaults: () => ({ title: 'Load Optimized Defaults', text: 'Load Optimized Defaults?', sel: 0, yes: () => { b.d = clone(DEFAULTS); } }),
  };
  const box = (t, inner) => `<div class="b-pop"><div class="b-box"><h4>${t}</h4>${inner}</div></div>`;
  const current = () => { const sels = biosItems(b.tab, b.d).filter(selectable); return { sels, cur: sels[b.sel] }; };

  const render = () => {
    const items = biosItems(b.tab, b.d), cur = items.filter(selectable)[b.sel]; // mesma lista, senão it === cur nunca bate
    const row = it => it.header ? `<div class="b-head">${it.header}</div>` :
      `<div class="b-row${it === cur ? ' sel' : ''}${selectable(it) ? '' : ' info'}"><span>${it.label}</span>` +
      `<span>${it.key || it.boot !== undefined ? `[${it.value}]` : it.value ?? ''}</span></div>`;
    let over = '';
    if (b.popup) over = box(b.popup.title, b.popup.opts.map((o, i) => `<div class="opt${i === b.popup.sel ? ' sel' : ''}">${o}</div>`).join(''));
    if (b.dialog) over = box(b.dialog.title, `<p>${b.dialog.text}</p><div class="b-btns">` +
      ['Yes', 'No'].map((o, i) => `<span class="opt${i === b.dialog.sel ? ' sel' : ''}">${o}</span>`).join('') + '</div>');
    $app.innerHTML = `<div class="bios"><div class="b-title">SimBIOS Setup Utility - Copyright (C) 2026</div>
      <div class="b-tabs">${TABS.map((t, i) => `<span class="${i === b.tab ? 'on' : ''}">${t}</span>`).join('')}</div>
      <div class="b-body"><div class="b-main">${items.map(row).join('')}</div>
      <div class="b-help"><p>${cur?.help || 'Informações do sistema.'}</p><div class="b-keys">→←: Select Screen
↑↓: Select Item
Enter: Select
+/-: Change Opt.
F9: Optimized Defaults
F10: Save &amp; Exit
ESC: Exit</div></div></div>
      <div class="b-foot">Version 2.20.1271. Copyright (C) 2026 SimBIOS (simulador)</div>${over}</div>`;
  };

  const change = (cur, dir) => {
    if (cur.key) { const o = cur.opts; b.d[cur.key] = o[(o.indexOf(cur.value) + (dir > 0 ? 1 : o.length - 1)) % o.length]; }
    else if (cur.boot !== undefined) {
      const o = b.d.bootOrder, i = cur.boot, j = i + dir;
      if (j >= 0 && j < o.length) { [o[i], o[j]] = [o[j], o[i]]; b.sel += dir; }
    }
  };
  const activate = cur => {
    if (cur.key) b.popup = { title: cur.label, opts: cur.opts, sel: cur.opts.indexOf(cur.value), pick: i => { b.d[cur.key] = cur.opts[i]; } };
    else if (cur.boot !== undefined) {
      const devs = Object.keys(DEVICES);
      b.popup = { title: cur.label, opts: devs.map(x => DEVICES[x]()), sel: devs.indexOf(b.d.bootOrder[cur.boot]), pick: j => {
        const o = b.d.bootOrder, a = cur.boot, z = o.indexOf(devs[j]); [o[a], o[z]] = [o[z], o[a]];
      } };
    } else if (cur.act === 'override') bootSeq(0, [cur.dev]);
    else b.dialog = DLG[cur.act]();
  };

  const h = e => {
    const k = e.key;
    if (/^(F\d+|Arrow\w+|Escape|Enter)$/.test(k)) e.preventDefault();
    if (b.dialog) {
      if (k === 'ArrowLeft' || k === 'ArrowRight') b.dialog.sel ^= 1;
      else if (k === 'Enter') { const dl = b.dialog; b.dialog = null; if (dl.sel === 0) dl.yes(); }
      else if (k === 'Escape') b.dialog = null;
    } else if (b.popup) {
      const p = b.popup, n = p.opts.length;
      if (k === 'ArrowUp') p.sel = (p.sel + n - 1) % n;
      else if (k === 'ArrowDown') p.sel = (p.sel + 1) % n;
      else if (k === 'Enter') { b.popup = null; p.pick(p.sel); }
      else if (k === 'Escape') b.popup = null;
    } else {
      const { sels, cur } = current(), n = sels.length;
      if (k === 'ArrowRight' || k === 'ArrowLeft') { b.tab = (b.tab + (k === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length; b.sel = 0; }
      else if (k === 'ArrowDown' && n) b.sel = (b.sel + 1) % n;
      else if (k === 'ArrowUp' && n) b.sel = (b.sel + n - 1) % n;
      else if (k === 'Enter' && cur) activate(cur);
      else if (k.length === 1 && '+=-_'.includes(k) && cur) change(cur, '+='.includes(k) ? -1 : 1);
      else if (k === 'F9') b.dialog = DLG.defaults();
      else if (k === 'F10') b.dialog = DLG.save();
      else if (k === 'Escape') b.dialog = DLG.discard();
    }
    if (keyHandler === h) render(); // se a ação saiu do BIOS (salvar, boot), não redesenha
  };
  screen('', h);
  render();
}

// ---------------- Instalação do Windows ----------------
function setupLoading() {
  screen(`<div class="boot-win">${winLogo()}${spinner()}</div>`);
  after(3000, setupLang);
}

function setupScreen(body, back) {
  screen(`<div class="setup-bg"><div class="win"><div class="win-title">${back ? '<button class="back" id="back">←</button>' : ''}
    ${winLogo('tiny')} Instalação do Windows<button class="x" id="x">✕</button></div>
    <div class="win-body">${body}</div></div></div>`, enterClicks('next'));
  on('x', () => confirm('Tem certeza de que deseja cancelar a instalação do Windows?') && post());
  if (back) on('back', () => back());
  $app.querySelector('.win-body input')?.focus();
}
const nextBtn = (label = 'Avançar', left = '<span></span>') => `<div class="foot">${left}<button id="next">${label}</button></div>`;

function setupLang() {
  setupScreen(`<div class="center">${winLogo('small')}<h2 style="font-weight:400">Windows ${state.setup.ver}</h2></div>
    <div class="form">
      <label>Idioma a ser instalado: <select><option>Português (Brasil)</option><option>English (United States)</option></select></label>
      <label>Formato de hora e moeda: <select><option>Português (Brasil)</option><option>Inglês (Estados Unidos)</option></select></label>
      <label>Teclado ou método de entrada: <select><option>Português (Brasil ABNT2)</option><option>Português (Brasil ABNT)</option><option>Estados Unidos-Internacional</option></select></label>
    </div>
    <p class="muted">Insira seu idioma e outras preferências e clique em "Avançar" para continuar.</p>
    ${nextBtn('Avançar', '<span class="muted">Simulador educacional — não afiliado à Microsoft.</span>')}`);
  on('next', setupInstall);
}

function setupInstall() {
  setupScreen(`<div class="center" style="margin-top:40px">${winLogo('small')}<h2 style="font-weight:400">Windows ${state.setup.ver}</h2></div>
    <button class="install-now" id="next">Instalar agora</button>
    <div class="foot"><a id="repair">Reparar o computador</a><span></span></div>`, setupLang);
  on('repair', () => alert('As opções de recuperação não estão disponíveis neste simulador.'));
  on('next', () => {
    setupScreen(`<div class="center" style="margin:auto">${spinner('dark')}<p>A Instalação está sendo iniciada</p></div>`);
    after(2500, setupKey);
  });
}

function setupKey() {
  setupScreen(`<h3>Ativar o Windows</h3>
    <p>Se esta é a primeira vez que você está instalando o Windows neste PC (ou se você está instalando uma edição diferente), insira uma chave do produto válida do Windows.</p>
    <p>A chave do produto tem a seguinte aparência: XXXXX-XXXXX-XXXXX-XXXXX-XXXXX</p>
    <input id="key" class="key" maxlength="29">
    <p class="err" id="err"></p>
    ${nextBtn('Avançar', '<a id="nokey">Não tenho a chave do produto</a>')}`, setupInstall);
  $('key').addEventListener('input', e => {
    const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 25);
    e.target.value = (v.match(/.{1,5}/g) || []).join('-');
  });
  on('nokey', () => setupEdition());
  on('next', () => {
    if (!/^([A-Z0-9]{5}-){4}[A-Z0-9]{5}$/.test($('key').value)) return void ($('err').textContent = 'Esta chave do produto não funcionou. Verifique-a e tente novamente, ou tente outra chave.');
    state.setup.edition = `Windows ${state.setup.ver} Pro`;
    compatCheck();
  });
}

function setupEdition(sel = 3) {
  const EDITIONS = ['Home', 'Home N', 'Education', 'Pro', 'Pro N', 'Pro for Workstations'].map(e => `Windows ${state.setup.ver} ${e}`);
  setupScreen(`<h3>Selecione o sistema operacional que você deseja instalar</h3>
    <table class="list"><thead><tr><th>Sistema operacional</th><th>Arquitetura</th><th>Data de modificação</th></tr></thead>
    <tbody id="rows">${EDITIONS.map((e, i) => `<tr data-id="${i}" class="${i === sel ? 'sel' : ''}"><td>${e}</td><td>x64</td><td>05/10/2026</td></tr>`).join('')}</tbody></table>
    <p>Descrição:<br>${EDITIONS[sel]}</p>${nextBtn()}`, setupKey);
  $('rows').addEventListener('click', e => { const tr = e.target.closest('tr'); if (tr) setupEdition(+tr.dataset.id); });
  on('next', () => { state.setup.edition = EDITIONS[sel]; compatCheck(); });
}

function compatCheck() {
  const fails = [state.cfg.secureBoot !== 'Enabled' && 'Secure Boot desativado', state.cfg.tpm !== 'Enabled' && 'TPM 2.0 desativado'].filter(Boolean);
  if (state.setup.ver === 10 || !fails.length) return setupLicense(); // só o Windows 11 exige Secure Boot e TPM
  setupScreen(`<h3>Este PC não pode executar o Windows 11</h3>
    <p>Este PC não atende aos requisitos mínimos do sistema para instalar esta versão do Windows.</p>
    <p class="muted">Simulador — itens não atendidos: ${fails.join(', ')}. Ajuste no BIOS/UEFI (DEL/F2 ao ligar).</p>
    ${nextBtn('Reiniciar o PC')}`, () => setupEdition());
  on('next', post);
}

function setupLicense() {
  setupScreen(`<h3>Avisos aplicáveis e termos de licença</h3>
    <div class="license">TERMOS DE LICENÇA DE SOFTWARE (TEXTO DE EXEMPLO DO SIMULADOR)

1. Este é um texto fictício usado apenas para fins de treinamento.
2. Ao aceitar, você concorda em praticar a instalação quantas vezes quiser.
3. Nenhum software real é instalado e nenhum dado do seu computador é alterado.
4. Atualizações: na instalação real, o Windows baixa atualizações automaticamente quando conectado à Internet.
5. Ativação: na instalação real, o Windows precisa ser ativado com uma licença válida.</div>
    <label><input type="checkbox" id="ok"> Aceito os termos de licença</label>
    ${nextBtn()}`, () => setupEdition());
  $('next').disabled = true;
  $('ok').addEventListener('change', e => { $('next').disabled = !e.target.checked; });
  on('next', setupType);
}

function setupType() {
  setupScreen(`<h3>Que tipo de instalação você deseja?</h3>
    <button class="choice" id="up"><b>Atualização: instalar o Windows e manter arquivos, configurações e aplicativos</b>
      Os arquivos, configurações e aplicativos são movidos para o Windows com esta opção. Ela só está disponível quando uma versão compatível do Windows já está em execução no computador.</button>
    <button class="choice" id="custom"><b>Personalizada: instalar apenas o Windows (avançado)</b>
      Os arquivos, configurações e aplicativos não são movidos para o Windows com esta opção. Se você deseja fazer alterações em partições e unidades, inicie o computador usando o disco de instalação.</button>
    <p class="err" id="err"></p>`, setupLicense);
  on('up', () => { $('err').textContent = 'A atualização não está disponível ao iniciar pelo disco de instalação. Para atualizar, inicie a instalação a partir do Windows.'; });
  on('custom', setupDisk);
}

function setupDisk() {
  const S = state.setup, raid = state.cfg.sata === 'RAID', rows = raid ? [] : diskRows();
  if (!rows.some(r => r.id === S.sel)) S.sel = rows.at(-1)?.id;
  const sel = rows.find(r => r.id === S.sel), idx = sel && sel.id !== 'u' ? +sel.id.slice(1) : -1;
  setupScreen(`<h3>Onde deseja instalar o Windows?</h3>
    <table class="list"><thead><tr><th>Nome</th><th>Tamanho total</th><th>Espaço livre</th><th>Tipo</th></tr></thead>
    <tbody id="rows">${rows.map(r => `<tr data-id="${r.id}" class="${r.id === S.sel ? 'sel' : ''}"><td>💽 ${r.name}</td><td>${fmt(r.total)}</td><td>${fmt(r.free)}</td><td>${r.type}</td></tr>`).join('')}</tbody></table>
    ${raid ? '<p>Não encontramos nenhuma unidade. Para obter um driver de armazenamento, clique em Carregar driver.</p>' : ''}
    <div class="tools"><a id="refresh">🔄 Atualizar</a><a id="del">✖ Excluir</a><a id="format">🧹 Formatar</a><a id="new">✳ Novo</a><a id="load">💿 Carregar driver</a></div>
    <div id="newbox"></div><p class="err" id="err"></p>${nextBtn()}`, setupType);
  if (!rows.length) $('next').disabled = true;
  $('rows').addEventListener('click', e => { const tr = e.target.closest('tr'); if (tr) { S.sel = tr.dataset.id; setupDisk(); } });
  on('refresh', setupDisk);
  on('load', () => alert('Nenhum driver de dispositivo assinado foi encontrado. Verifique se a mídia de instalação contém os drivers corretos.'));
  on('del', () => {
    if (idx < 0 || !confirm('Esta partição pode conter arquivos de recuperação, arquivos do sistema ou software importante. Se você excluí-la, todos os dados armazenados nela serão perdidos.')) return;
    state.parts.splice(idx, 1); S.sel = 'u'; setupDisk();
  });
  on('format', () => { if (idx >= 0 && confirm('Se você formatar esta partição, todos os dados armazenados nela serão perdidos.')) setupDisk(); });
  on('new', () => {
    if (sel?.id !== 'u') return;
    $('newbox').innerHTML = `Tamanho: <input id="size" type="number" value="${sel.free}" min="1000" max="${sel.free}"> MB <button id="apply">Aplicar</button> <button id="cancel">Cancelar</button>`;
    on('cancel', setupDisk);
    on('apply', () => {
      const mb = Math.min(Math.floor(+$('size').value), sel.free);
      if (!(mb >= 1000)) return void ($('err').textContent = 'Informe um tamanho de pelo menos 1000 MB.');
      if (!state.parts.length && !confirm('Para garantir que todos os recursos do Windows funcionem corretamente, o Windows pode criar partições adicionais para os arquivos do sistema.')) return;
      makeParts(state.parts, mb); setupDisk();
    });
  });
  on('next', () => {
    if (sel?.id === 'u') { makeParts(state.parts, sel.free); S.sel = 'p' + (state.parts.length - 1); }
    else if (state.parts[idx]?.type !== 'Primária') return void ($('err').textContent = 'Não é possível instalar o Windows nesta partição. Escolha uma partição Primária ou o espaço não alocado.');
    setupInstalling();
  });
}

function setupInstalling() {
  const steps = ['Copiando arquivos do Windows', 'Preparando arquivos para instalação', 'Instalando recursos', 'Instalando atualizações', 'Concluindo'];
  const stepMs = [50, 60, 30, 20, 20];
  setupScreen(`<h3>Instalando o Windows</h3><p>Status</p><ul class="steps" id="steps"></ul>
    <div class="foot"><div style="flex:1"><div class="bar"><i id="bar"></i></div></div></div>`);
  const draw = (s, p) => {
    $('steps').innerHTML = steps.map((t, i) => `<li class="${i < s ? 'done' : i === s ? 'cur' : ''}">${t}${i === s && i < 2 ? ` (${p}%)` : ''}</li>`).join('');
    $('bar').style.width = ((s + p / 100) / steps.length * 100) + '%';
  };
  const run = s => s === steps.length ? setupDone() : count(stepMs[s], p => draw(s, p), () => run(s + 1));
  run(0);
}

function setupDone() {
  // O instalador registra o "Windows Boot Manager" e o coloca em 1º na ordem de boot UEFI.
  Object.assign(state, { os: 'win' + state.setup.ver, oobeDone: false, user: null, online: false });
  hddFirst();
  setupScreen(`<h3>O Windows precisa ser reiniciado para continuar</h3><p>Reiniciando em <span id="n">10</span> segundos</p>${nextBtn('Reiniciar agora')}`);
  on('next', post);
  const tick = n => { if (!n) return post(); $('n').textContent = n; after(1000, () => tick(n - 1)); };
  tick(10);
}

// ---------------- Primeira inicialização / OOBE ----------------
function windowsBoot() {
  screen(`<div class="boot-win">${winLogo()}${spinner()}<p id="msg"></p></div>`);
  if (state.oobeDone) return after(3000, lockScreen);
  after(2500, () => count(40, p => { $('msg').textContent = `Preparando dispositivos ${p}%`; }, () => {
    $('msg').textContent = 'Preparando';
    after(2500, oobeRegion);
  }));
}

function oobe(icon, title, body, buttons) {
  screen(`<div class="oobe"><div class="oobe-card"><div class="oobe-art">${icon}</div>
    <div class="oobe-panel"><h1>${title}</h1>${body}<div class="oobe-btns">${buttons}</div></div></div></div>`, enterClicks('next'));
  $app.querySelector('.oobe input')?.focus();
}
const optList = (items, sel = 0) => `<div class="opts" id="opts">${items.map((t, i) => `<div class="opt${i === sel ? ' sel' : ''}" data-i="${i}">${t}</div>`).join('')}</div>`;
function bindList(onPick) {
  $('opts').addEventListener('click', e => {
    const o = e.target.closest('.opt'); if (!o) return;
    $app.querySelectorAll('.opt').forEach(x => x.classList.toggle('sel', x === o));
    onPick(+o.dataset.i);
  });
}
// Tela de um campo: validate(v) devolve a mensagem de erro, ou '' se estiver ok.
function ask(icon, title, text, attrs, validate, next, extra = '') {
  oobe(icon, title, `<p>${text}</p><input id="in" ${attrs}><p class="err" id="err"></p>${extra}`, '<button id="next" class="pri">Avançar</button>');
  on('next', () => { const v = $('in').value, msg = validate(v); if (msg) $('err').textContent = msg; else next(v); });
}

function oobeRegion() {
  const items = ['Brasil', 'Portugal', 'Angola', 'Moçambique', 'Estados Unidos', 'Espanha'];
  let sel = 0;
  oobe('🌎', state.os === 'win10' ? 'Vamos começar com a região. Isso está certo?' : 'Este é o país ou região certo?', optList(items), '<button id="next" class="pri">Sim</button>');
  bindList(i => { sel = i; });
  on('next', () => { state.region = items[sel]; oobeKb(); });
}

function oobeKb() {
  oobe('⌨️', 'Este é o método de teclado ou layout certo?', optList(['Português (Brasil ABNT2)', 'Português (Brasil ABNT)', 'Estados Unidos-Internacional', 'Português (Portugal)']), '<button id="next" class="pri">Sim</button>');
  bindList(() => {});
  on('next', () => {
    oobe('⌨️', 'Deseja adicionar um segundo layout de teclado?', '', '<button id="add">Adicionar layout</button><button id="next" class="pri">Ignorar</button>');
    on('add', oobeNet); on('next', oobeNet);
  });
}

function oobeNet() {
  const nets = ['Casa_5G', 'Escritorio', 'Visitantes'];
  oobe('📶', 'Vamos conectar você a uma rede', `<p>Você precisará de uma conexão com a Internet para continuar configurando seu dispositivo.</p>
    ${optList(nets.map(n => `📶 ${n} <small>— Seguro</small>`), -1)}<div id="conn"></div><a id="nonet">Não tenho Internet</a>`,
    '<button id="next" class="pri" disabled>Avançar</button>');
  bindList(i => {
    $('conn').innerHTML = `<input id="pw" type="password" placeholder="Insira a chave de segurança de rede"><p class="err" id="err"></p><button id="go">Conectar</button>`;
    $('pw').focus();
    on('go', () => {
      if ($('pw').value.length < 8) return void ($('err').textContent = 'A chave de segurança de rede deve ter pelo menos 8 caracteres.');
      state.online = true;
      $('conn').innerHTML = `<p>✔ ${nets[i]} — Conectado, seguro</p>`;
      $('next').disabled = false;
    });
  });
  on('nonet', () => {
    oobe('📶', 'Há muito mais para descobrir quando você se conecta à Internet', '<p>Conecte-se agora para obter os recursos e atualizações de segurança mais recentes.</p>',
      '<button id="lim">Continuar com configuração limitada</button><button id="next" class="pri">Conectar agora</button>');
    on('lim', () => { state.online = false; oobeName(); });
    on('next', oobeNet);
  });
  on('next', oobeName);
}

function oobeName() {
  const go = name => { state.pcName = name; state.online ? accMs() : accLocal(); };
  ask('💻', 'Vamos dar um nome ao seu dispositivo', 'Escolha um nome exclusivo e fácil de identificar. Até 15 caracteres: letras, números e hífen.', 'maxlength="15"',
    v => /^[A-Za-z0-9-]{1,15}$/.test(v) && !/^\d+$/.test(v) ? '' : 'Esse nome não é válido. Use letras, números e hífen (não pode ser só números).',
    go, '<a id="skip">Ignorar por enquanto</a>');
  on('skip', () => go('DESKTOP-' + Math.random().toString(36).slice(2, 9).toUpperCase()));
}

function accMs() {
  ask('👤', 'Vamos adicionar sua conta Microsoft', 'Entre para usar seus aplicativos, arquivos e configurações em todos os seus dispositivos.', 'type="email" placeholder="Email, telefone ou Skype"',
    v => /^\S+@\S+\.\S+$/.test(v) ? '' : 'Insira um endereço de email válido.',
    email => ask('🔐', 'Insira a senha', esc(email), 'type="password" placeholder="Senha"', v => v ? '' : 'Insira a senha da sua conta.', () => pinScreen(email)),
    '<a id="offline">Opções de entrada › Conta offline</a>');
  on('offline', accLocal);
}

function pinScreen(email) {
  oobe('🔐', 'Criar um PIN', `<p>Um PIN é uma forma mais rápida e segura de entrar no dispositivo.</p>
    <input id="p1" type="password" inputmode="numeric" placeholder="Novo PIN"><input id="p2" type="password" inputmode="numeric" placeholder="Confirmar PIN"><p class="err" id="err"></p>`,
    '<button id="next" class="pri">OK</button>');
  on('next', () => {
    const a = $('p1').value, b = $('p2').value;
    if (!/^\d{4,}$/.test(a)) return void ($('err').textContent = 'O PIN deve ter pelo menos 4 dígitos.');
    if (a !== b) return void ($('err').textContent = 'Os PINs não coincidem.');
    state.user = { name: email.split('@')[0], email, pin: a };
    privacy();
  });
}

function accLocal() {
  ask('👤', 'Quem vai usar este dispositivo?', 'Qual nome você deseja usar?', 'maxlength="20" placeholder="Nome"',
    v => !v.trim() ? 'Insira um nome de usuário.'
      : /[\\/"[\]:|<>+=;,?*@]/.test(v) ? 'O nome de usuário contém caracteres inválidos.'
      : /^(administrador|administrator|convidado|guest)$/i.test(v.trim()) ? 'Esse nome de usuário é reservado. Escolha outro.' : '',
    name => ask('🔐', 'Crie uma senha fácil de lembrar', 'Deixe em branco se não quiser usar senha.', 'type="password" placeholder="Senha"', () => '',
      pw => pw
        ? ask('🔐', 'Confirme sua senha', 'Digite a senha novamente.', 'type="password" placeholder="Confirmar senha"', v => v === pw ? '' : 'As senhas não coincidem.', () => questions(name.trim(), pw))
        : (state.user = { name: name.trim(), password: '' }, privacy())));
}

const QS = ['Qual era o nome do seu primeiro animal de estimação?', 'Qual é o nome da cidade em que você nasceu?', 'Qual era o seu apelido de infância?',
  'Qual é o nome da cidade em que seus pais se conheceram?', 'Qual é o primeiro nome do seu primo mais velho?', 'Qual é o nome da primeira escola que você frequentou?'];
function questions(name, password) {
  const block = i => `<select id="q${i}">${QS.map((q, j) => `<option ${i === j ? 'selected' : ''}>${q}</option>`).join('')}</select><input id="a${i}" placeholder="Sua resposta">`;
  oobe('🔐', 'Crie perguntas de segurança para esta conta', `<p>Se você esquecer sua senha, estas perguntas ajudarão a recuperá-la.</p>${[0, 1, 2].map(block).join('')}<p class="err" id="err"></p>`,
    '<button id="next" class="pri">Avançar</button>');
  on('next', () => {
    const qs = [0, 1, 2].map(i => $('q' + i).value), ans = [0, 1, 2].map(i => $('a' + i).value.trim());
    if (new Set(qs).size < 3) return void ($('err').textContent = 'Escolha três perguntas diferentes.');
    if (ans.some(a => !a)) return void ($('err').textContent = 'Responda às três perguntas.');
    state.user = { name, password };
    privacy();
  });
}

function privacy() {
  const items = ['Localização', 'Encontrar meu dispositivo', 'Enviar dados de diagnóstico opcionais', 'Aprimorar escrita à tinta e digitação', 'Experiências personalizadas', 'Permitir que aplicativos usem a ID de anúncio'];
  oobe('🛡️', 'Escolha as configurações de privacidade para o seu dispositivo', `<div class="priv">${items.map(t => `<label>${t}<input type="checkbox" checked></label>`).join('')}</div>`,
    '<button id="next" class="pri">Aceitar</button>');
  on('next', hi);
}

function hi() {
  const msgs = ['Oi.', 'Estamos preparando tudo para você', 'Isso pode levar alguns minutos', 'Não desligue o PC'];
  const show = i => {
    if (i === msgs.length) { state.oobeDone = true; return desktop(); }
    screen(`<div class="hi"><p>${msgs[i]}</p></div>`);
    after(2500, () => show(i + 1));
  };
  show(0);
}

// ---------------- Bloqueio / Desktop ----------------
function lockScreen() {
  const d = new Date();
  screen(`<div class="lock" id="lk"><div class="time">${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div>
    <div class="date">${d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</div></div>`, login);
  on('lk', login);
}

function login() {
  const u = state.user, secret = u.pin || u.password;
  screen(`<div class="lock login"><div class="avatar">👤</div><h2>${esc(u.name)}</h2>
    ${secret ? `<input id="in" type="password" placeholder="${u.pin ? 'PIN' : 'Senha'}">` : ''}<p id="err"></p><button id="go">Entrar</button></div>`, enterClicks('go'));
  $('in')?.focus();
  on('go', () => {
    if (secret && $('in').value !== secret) return void ($('err').textContent = u.pin ? 'O PIN está incorreto. Tente novamente.' : 'A senha está incorreta. Tente novamente.');
    screen(`<div class="boot-win desk-bg">${spinner()}<p>Bem-vindo(a)</p></div>`);
    after(1500, desktop);
  });
}

function desktop() {
  const apps = [['🌐', 'Edge'], ['📁', 'Explorador'], ['⚙️', 'Configurações'], ['🛍️', 'Store'], ['📝', 'Bloco de Notas'], ['🧮', 'Calculadora'],
    ['🖼️', 'Fotos'], ['🎵', 'Mídia'], ['📧', 'Email'], ['📅', 'Calendário'], ['🗺️', 'Mapas'], ['🎮', 'Xbox']];
  screen(`<div class="desk${state.os === 'win10' ? ' w10' : ''}"><div class="dicon">🗑️<span>Lixeira</span></div>
    <div class="start hidden" id="sm"><input placeholder="🔍 Digite aqui para pesquisar"><h4>Fixado</h4>
      <div class="sm-grid">${apps.map(([i, n]) => `<div>${i}<span>${n}</span></div>`).join('')}</div>
      <div class="sm-foot"><span>👤 ${esc(state.user?.name || 'Usuário')}</span><span><button id="restart">⟳ Reiniciar</button><button id="off">⏻ Desligar</button></span></div></div>
    <div class="taskbar"><button id="st" title="Iniciar">${winLogo('tiny')}</button><button>🔍</button><button>📁</button><button>🌐</button><div class="tray" id="clk"></div></div></div>`);
  on('st', () => $('sm').classList.toggle('hidden'));
  on('restart', () => bye('Reiniciando', post));
  on('off', () => bye('Desligando', power));
  clockTick('clk');
}

function bye(msg, then) {
  screen(`<div class="boot-win desk-bg">${spinner()}<p>${msg}</p></div>`);
  after(2500, then);
}

power();
