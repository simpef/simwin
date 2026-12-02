'use strict';
// Ubuntu 24.04 LTS: GRUB do pendrive → instalador → reinício → login (GDM) → GNOME.
// Usa os helpers de app.js (screen, after, $, on, esc, optList, bindList, enterClicks, state...).

const U = {}; // respostas do instalador
const ubuLogo = '<div class="ubu-logo"><span class="ubu-dot"></span>ubuntu</div>';

// Menu GRUB genérico: entries = [{ label, go }], executa a destacada após `timeout` s sem tecla.
function grubMenu(entries, timeout) {
  let sel = 0, left = timeout;
  const render = () => {
    $app.innerHTML = `<div class="grub"><p class="g-title">GNU GRUB  version 2.12</p>
      <div class="g-box">${entries.map((e, i) => `<div class="${i === sel ? 'sel' : ''}">${i === sel ? '*' : ' '}${e.label}</div>`).join('')}</div>
      <p class="g-help">Use the ▲ and ▼ keys to select which entry is highlighted.
Press enter to boot the selected OS.${left !== null ? `\nThe highlighted entry will be executed automatically in ${left}s.` : ''}</p></div>`;
  };
  screen('', e => {
    e.preventDefault();
    left = null;
    const n = entries.length;
    if (e.key === 'ArrowUp') sel = (sel + n - 1) % n;
    else if (e.key === 'ArrowDown') sel = (sel + 1) % n;
    else if (e.key === 'Enter') return entries[sel].go();
    render();
  });
  const tick = () => { if (left === null) return; if (left === 0) return entries[sel].go(); render(); left--; after(1000, tick); };
  tick();
}

function grubLive(next) {
  grubMenu([
    { label: 'Try or Install Ubuntu', go: ubuLiveBoot },
    { label: 'Ubuntu (safe graphics)', go: ubuLiveBoot },
    { label: 'Boot from next volume', go: next },
    { label: 'UEFI Firmware Settings', go: bios },
  ], 10);
}

function ubuSplash(then, ms = 3500) {
  screen(`<div class="ubu-boot">${ubuLogo}${spinner()}</div>`);
  after(ms, then);
}
const ubuLiveBoot = () => ubuSplash(ubuLang);

// ---------------- Instalador ----------------
const radios = (name, items, sel = 0) => items.map((t, i) =>
  `<label class="u-radio"><input type="radio" name="${name}" value="${i}"${i === sel ? ' checked' : ''}> ${t}</label>`).join('');
const radio = name => +document.querySelector(`input[name="${name}"]:checked`).value;

function ubuWin(title, body, back, nextLabel = 'Próximo') {
  screen(`<div class="ubu-desk"><div class="u-win"><div class="u-title">Instalar o Ubuntu 24.04 LTS<button class="u-x" id="x">✕</button></div>
    <div class="u-body"><h2>${title}</h2>${body}</div>
    <div class="u-foot">${back ? '<button id="back">Voltar</button>' : '<span></span>'}<button id="next" class="u-pri">${nextLabel}</button></div></div></div>`, enterClicks('next'));
  on('x', () => confirm('Deseja sair do instalador?') && ubuDesktop(true));
  if (back) on('back', () => back());
  $app.querySelector('.u-body input:not([type=radio]):not([type=checkbox])')?.focus();
}

function ubuLang() {
  ubuWin('Bem-vindo ao Ubuntu', `<p>Escolha seu idioma:</p>${optList(['Deutsch', 'English', 'Español', 'Français', 'Italiano', 'Português', 'Português do Brasil'], 6)}`);
  bindList(() => {});
  on('next', ubuKb);
}

function ubuKb() {
  ubuWin('Layout do teclado', `${optList(['Português (Brasil)', 'Português (Brasil) - ABNT2 alternativo', 'Inglês (EUA)', 'Português'])}
    <input placeholder="Digite aqui para testar seu teclado">`, ubuLang);
  bindList(() => {});
  on('next', ubuNet);
}

function ubuNet() {
  ubuWin('Conectar à internet', `<p>Conectar este computador à internet ajuda o Ubuntu a instalar softwares extras e escolher seu fuso horário.</p>
    ${radios('net', ['Usar conexão cabeada', 'Conectar a uma rede Wi-Fi', 'Não quero me conectar à internet agora'], 2)}`, ubuKb);
  on('next', () => { U.online = radio('net') !== 2; ubuTry(); });
}

function ubuTry() {
  ubuWin('O que você deseja fazer com o Ubuntu?', radios('try', [
    '<b>Instalar o Ubuntu</b><br><small>Instala o Ubuntu junto com ou em vez do seu sistema atual.</small>',
    '<b>Experimentar o Ubuntu</b><br><small>Experimenta sem fazer alterações no computador.</small>']), ubuNet);
  on('next', () => radio('try') ? ubuDesktop(true) : ubuApps());
}

function ubuApps() {
  ubuWin('Aplicativos', radios('apps', [
    '<b>Seleção padrão</b><br><small>Apenas o essencial: utilitários e navegador.</small>',
    '<b>Seleção ampliada</b><br><small>Ferramentas de escritório e utilitários adicionais. Útil para uso offline.</small>']), ubuTry);
  on('next', () => { U.apps = radio('apps') ? 'Seleção ampliada' : 'Seleção padrão'; ubuOptimize(); });
}

function ubuOptimize() {
  ubuWin('Otimizar seu computador', `<label class="u-radio"><input type="checkbox"> <b>Instalar softwares de terceiros para placa gráfica e Wi-Fi</b><br><small>Esses softwares estão sujeitos aos termos de licença incluídos na documentação.</small></label>
    <label class="u-radio"><input type="checkbox"> <b>Baixar e instalar suporte para formatos de mídia adicionais</b></label>`, ubuApps);
  on('next', ubuDisk);
}

function ubuDisk() {
  const names = { win10: 'Windows 10', win11: 'Windows 11', ubuntu: 'Ubuntu 24.04 LTS' };
  ubuWin('Como você quer instalar o Ubuntu?', `<p>${state.os ? `Este computador tem atualmente ${names[state.os]} instalado.` : 'Este computador atualmente não tem sistemas operacionais detectados.'}</p>
    ${radios('disk', ['<b>Apagar disco e instalar o Ubuntu</b><br><small>Atenção: isto apagará todos os seus programas, documentos, fotos, músicas e outros arquivos em todos os sistemas operacionais.</small>',
      '<b>Instalação manual</b><br><small>Você pode criar ou redimensionar partições por conta própria.</small>'])}
    <p class="err" id="err"></p>`, ubuOptimize);
  on('next', () => radio('disk') ? void ($('err').textContent = 'A instalação manual não está disponível neste simulador.') : ubuDiskPick());
}

function ubuDiskPick() {
  const raid = state.cfg.sata === 'RAID';
  ubuWin('Apagar disco e instalar o Ubuntu', raid
    ? '<p class="err">Nenhum disco encontrado. Este computador usa Intel RST (modo RAID). Desative o RST no BIOS (SATA Mode = AHCI) para continuar.</p>'
    : `<p>Selecione o disco:</p><select><option>sda — Samsung SSD 860 EVO (500,1 GB)</option></select>
       <p class="err">⚠ Todos os dados deste disco serão apagados.</p>`, ubuDisk);
  if (raid) $('next').disabled = true;
  on('next', ubuUser);
}

function ubuUser() {
  ubuWin('Criar sua conta', `<div class="u-form">
    <label>Seu nome <input id="name"></label>
    <label>Nome do computador <input id="host"></label>
    <label>Seu nome de usuário <input id="user"></label>
    <label>Escolha uma senha <input id="pw" type="password"></label>
    <label>Confirme sua senha <input id="pw2" type="password"></label></div>
    <label class="u-radio"><input type="checkbox" id="req" checked> Exigir minha senha para entrar</label>
    <p class="err" id="err"></p>`, ubuDiskPick);
  // Sugere usuário e nome do computador a partir do nome, como o instalador real.
  $('name').addEventListener('input', e => {
    const u = e.target.value.split(' ')[0].normalize('NFD').replace(/[^A-Za-z0-9]/g, '').toLowerCase();
    $('user').value = u; $('host').value = u ? u + '-pc' : '';
  });
  on('next', () => {
    const v = id => $(id).value, err = msg => void ($('err').textContent = msg);
    if (!v('name').trim()) return err('Informe seu nome.');
    if (!/^[A-Za-z0-9-]{1,63}$/.test(v('host'))) return err('Nome do computador inválido: use letras, números e hífen.');
    if (!/^[a-z][a-z0-9_-]{0,31}$/.test(v('user'))) return err('Nome de usuário inválido: comece com letra minúscula; use só minúsculas, números, - e _.');
    if (!v('pw')) return err('Escolha uma senha.');
    if (v('pw') !== v('pw2')) return err('As senhas não coincidem.');
    U.user = { name: v('name').trim(), username: v('user'), password: v('pw'), requirePw: $('req').checked };
    U.host = v('host');
    ubuTz();
  });
}

function ubuTz() {
  const zones = ['America/Sao_Paulo', 'America/Manaus', 'America/Fortaleza', 'America/Cuiaba', 'Europe/Lisbon', 'Africa/Luanda'];
  ubuWin('Selecione seu fuso horário', `<select id="tz">${zones.map(z => `<option>${z}</option>`).join('')}</select>`, ubuUser);
  on('next', () => { U.tz = $('tz').value; ubuReview(); });
}

function ubuReview() {
  ubuWin('Revise suas escolhas', `<table class="u-sum">
    <tr><td>Disco</td><td>sda — Samsung SSD 860 EVO (apagar e instalar)</td></tr>
    <tr><td>Aplicativos</td><td>${U.apps}</td></tr>
    <tr><td>Usuário</td><td>${esc(U.user.username)} (${esc(U.user.name)})</td></tr>
    <tr><td>Computador</td><td>${esc(U.host)}</td></tr>
    <tr><td>Fuso horário</td><td>${U.tz}</td></tr></table>
    <p class="muted">Partições: sda1 — 1,1 GB EFI (FAT32) · sda2 — ext4 montada em /</p>`, ubuTz, 'Instalar');
  on('next', ubuInstalling);
}

function ubuInstalling() {
  const slides = ['Bem-vindo ao Ubuntu: rápido, seguro e livre.', 'Encontre milhares de aplicativos na App Center.',
    'Navegue na web com o Firefox.', 'Edite documentos com o LibreOffice.', 'Seus arquivos, organizados no Arquivos.'];
  const status = ['Copiando arquivos…', 'Instalando o sistema…', 'Configurando o hardware…', 'Removendo pacotes temporários…'];
  screen(`<div class="ubu-desk"><div class="u-win"><div class="u-title">Instalar o Ubuntu 24.04 LTS</div>
    <div class="u-body u-slide"><div class="u-icon">🐧</div><h2 id="slide"></h2></div>
    <div class="u-foot" style="flex-direction:column;align-items:stretch"><span id="st"></span><div class="bar"><i id="bar"></i></div></div></div></div>`);
  count(160, p => {
    $('slide').textContent = slides[Math.min(4, Math.floor(p / 20))];
    $('st').textContent = status[Math.min(3, Math.floor(p / 25))];
    $('bar').style.width = p + '%';
  }, ubuDone);
}

function ubuDone() {
  state.parts = [{ label: 'EFI', mb: 1100, type: 'Sistema (EFI)' }, { label: 'ubuntu', mb: DISK_MB - 1100, type: 'Linux (ext4)' }];
  Object.assign(state, { os: 'ubuntu', oobeDone: true, user: U.user, online: U.online });
  hddFirst();
  ubuWin('Instalação concluída', '<p>O Ubuntu 24.04 LTS está instalado e pronto para uso.</p><p>Reinicie para usar o novo sistema.</p>', null, 'Reiniciar agora');
  $('x').remove();
  on('next', () => screen('<div class="term blink">Please remove the installation medium, then press ENTER: </div>', e => e.key === 'Enter' && post()));
}

// ---------------- Sistema instalado ----------------
function ubuntuBoot() { ubuSplash(() => state.user.requirePw ? ubuLogin() : ubuDesktop(false), 3000); }

function ubuLogin() {
  const u = state.user;
  screen(`<div class="u-login"><div class="u-top"><span></span><span id="clk"></span><span>⏻</span></div>
    <div class="avatar">👤</div><h2>${esc(u.name)}</h2><input id="in" type="password" placeholder="Senha"><p id="err"></p>
    <button id="go">Entrar</button></div>`, enterClicks('go'));
  clockTick('clk');
  $('in').focus();
  on('go', () => $('in').value === u.password ? ubuDesktop(false) : void ($('err').textContent = 'Desculpe, isso não funcionou. Por favor, tente novamente.'));
}

function ubuDesktop(live) {
  const apps = [['🦊', 'Firefox'], ['📁', 'Arquivos'], ['🛍️', 'App Center'], ['❓', 'Ajuda'], ['🗑️', 'Lixeira']];
  screen(`<div class="ubu-desk u-home"><div class="u-top"><span>Atividades</span><span id="clk"></span><span><button id="pm">⏻ ▾</button></span></div>
    <div class="u-menu hidden" id="menu"><button id="restart">Reiniciar…</button><button id="off">Desligar…</button></div>
    <div class="u-dock">${apps.map(([i, n]) => `<button title="${n}">${i}</button>`).join('')}
      ${live ? '<button id="inst" title="Instalar Ubuntu 24.04 LTS">💿</button>' : ''}<button title="Mostrar aplicativos">⋮⋮⋮</button></div>
    ${live ? '<p class="u-hint">Modo de teste (live). Clique em 💿 na dock para instalar o Ubuntu.</p>' : ''}</div>`);
  clockTick('clk');
  on('inst', ubuLang);
  on('pm', () => $('menu').classList.toggle('hidden'));
  on('restart', () => ubuSplash(post, 2000));
  on('off', () => ubuSplash(power, 2000));
}
