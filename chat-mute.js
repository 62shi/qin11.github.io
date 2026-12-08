(function () {
  'use strict';

  const STORE_KEY = 'chat-mute-state-v1';
  const panel = document.getElementById('chat-mute-panel');
  const panelBody = document.getElementById('chat-mute-body');
  const closeBtn = document.getElementById('chat-mute-close');
  let currentPanelKind = 'private';

  function rootStore() {
    try { return window.xyStore('xy-home-v2'); } catch (e) { return null; }
  }

  function loadState() {
    const empty = { v: 1, convos: {} };
    try {
      const s = rootStore();
      const raw = s ? s.get(STORE_KEY) : localStorage.getItem('xy-home-v2:' + STORE_KEY);
      if (!raw) return empty;
      const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!obj || typeof obj !== 'object') return empty;
      if (!obj.convos || typeof obj.convos !== 'object') obj.convos = {};
      return obj;
    } catch (e) { return empty; }
  }

  function saveState(state) {
    try {
      const s = rootStore();
      const raw = JSON.stringify(state);
      if (s) s.set(STORE_KEY, raw); else localStorage.setItem('xy-home-v2:' + STORE_KEY, raw);
    } catch (e) {}
  }

  function convoKey(kind, id) { return String(kind) + ':' + String(id || 'default'); }
  function relKey(muter, target) { return String(muter) + '>>' + String(target); }

  function getConvo(kind, id, create) {
    const state = loadState();
    const key = convoKey(kind, id);
    let c = state.convos[key];
    if (!c) {
      c = { mutes: {}, requests: [] };
      if (create) { state.convos[key] = c; saveState(state); }
    }
    if (!c.mutes || typeof c.mutes !== 'object') c.mutes = {};
    if (!Array.isArray(c.requests)) c.requests = [];
    return c;
  }

  function putConvo(kind, id, convo) {
    const state = loadState();
    state.convos[convoKey(kind, id)] = convo;
    saveState(state);
  }

  function hookFor(kind) {
    return kind === 'group' ? window.__mochiGroupMuteHook : window.__mochiMuteHook;
  }

  function contextFor(kind) {
    const h = hookFor(kind);
    return h && h.context ? h.context() : { id: kind === 'group' ? 'default' : 'default', name: kind === 'group' ? '群聊' : 'TA' };
  }

  function membersFor(kind) {
    const h = hookFor(kind);
    try { return (h && h.members ? h.members() : []) || []; } catch (e) { return []; }
  }

  function nameOf(kind, id) {
    if (id === 'me') return '我';
    const m = membersFor(kind).find(x => x.id === id);
    return m && m.name ? m.name : String(id || '联系人');
  }

  function actorName(kind, id) {
    return id === 'me' ? '你' : nameOf(kind, id);
  }

  function validMember(kind, id) {
    return id === 'me' || membersFor(kind).some(m => m.id === id);
  }

  function activeRelation(convo, muter, target) {
    const r = convo.mutes[relKey(muter, target)];
    return r && r.active ? r : null;
  }

  function allActiveMutes(convo) {
    return Object.keys(convo.mutes).map(k => convo.mutes[k]).filter(r => r && r.active);
  }

  function sys(kind, text) {
    const h = hookFor(kind);
    if (h && h.addSystem) { try { h.addSystem(text); } catch (e) {} }
  }

  function toast(text) {
    try { if (typeof window.toast === 'function') window.toast(text); } catch (e) {}
  }

  function scopeWord(kind) { return kind === 'group' ? '本群' : '本聊天'; }

  function touch() {
    try {
      if (window.__mochiMuteHook && window.__mochiMuteHook.refresh) window.__mochiMuteHook.refresh();
    } catch (e) {}
    try {
      if (window.__mochiGroupMuteHook && window.__mochiGroupMuteHook.refresh) window.__mochiGroupMuteHook.refresh();
    } catch (e) {}
    updateButtons();
    if (panel && !panel.hidden) renderPanel(currentPanelKind);
  }

  function mute(kind, muter, target) {
    if (muter === target || !validMember(kind, muter) || !validMember(kind, target)) return false;
    const ctx = contextFor(kind);
    const convo = getConvo(kind, ctx.id, true);
    const key = relKey(muter, target);
    if (convo.mutes[key] && convo.mutes[key].active) return false;
    convo.mutes[key] = { muter: muter, target: target, active: true, at: Date.now() };
    convo.requests.forEach(r => {
      if (r.status === 'pending' && r.muter === muter && r.target === target) r.status = 'cancelled';
    });
    putConvo(kind, ctx.id, convo);
    if (muter === 'me') sys(kind, '你 已禁言 ' + nameOf(kind, target) + ' 在' + scopeWord(kind) + '中的发言');
    else sys(kind, nameOf(kind, muter) + ' 已禁言 你 在' + scopeWord(kind) + '中的发言');
    touch();
    return true;
  }

  function unmute(kind, muter, target, force) {
    const ctx = contextFor(kind);
    const convo = getConvo(kind, ctx.id, false);
    const key = relKey(muter, target);
    if (!convo.mutes[key] || !convo.mutes[key].active) return false;
    delete convo.mutes[key];
    convo.requests.forEach(r => {
      if (r.status === 'pending' && r.muter === muter && r.target === target) {
        r.status = 'accepted';
        r.decidedBy = muter;
        r.decidedAt = Date.now();
      }
    });
    putConvo(kind, ctx.id, convo);
    if (force) sys(kind, '你 已强制解除 ' + nameOf(kind, muter) + ' 对你的禁言');
    else if (muter === 'me') sys(kind, '你 已解除 ' + nameOf(kind, target) + ' 的禁言');
    else sys(kind, nameOf(kind, muter) + ' 已解除对你的禁言');
    touch();
    return true;
  }

  function forceUnmute(kind, muter) {
    if (muter === 'me') return false;
    return unmute(kind, muter, 'me', true);
  }

  function muteDesc(kind, r) {
    if (r.muter === 'me') return '你 设置的禁言';
    return nameOf(kind, r.muter) + ' 设置的禁言';
  }

  function requestDesc(kind, r) {
    if (r.helper && r.helper !== r.target) {
      if (r.target === 'me') return actorName(kind, r.helper) + ' 帮 你 申请解除 ' + muteDesc(kind, r);
      return actorName(kind, r.helper) + ' 帮 ' + nameOf(kind, r.target) + ' 申请解除 ' + muteDesc(kind, r);
    }
    return actorName(kind, r.requester) + ' 申请解除 ' + muteDesc(kind, r);
  }

  function requestPhrase(kind, r) {
    if (r.muter === 'me') {
      if (r.helper && r.helper !== r.target) return nameOf(kind, r.helper) + ' 帮 ' + nameOf(kind, r.target) + ' 提出的解除禁言申请';
      return nameOf(kind, r.target) + ' 的解除禁言申请';
    }
    if (r.helper && r.helper !== r.target) return nameOf(kind, r.helper) + ' 帮 你 提出的解除禁言申请';
    return '你的解除禁言申请';
  }

  function applyUnmute(kind, muter, target, requester, helper) {
    if (!validMember(kind, muter) || !validMember(kind, target) || !validMember(kind, requester)) return false;
    if (helper && !validMember(kind, helper)) return false;
    const ctx = contextFor(kind);
    const convo = getConvo(kind, ctx.id, true);
    if (!activeRelation(convo, muter, target)) { toast('当前没有需要解除的禁言'); return false; }
    const dup = convo.requests.some(r => r.status === 'pending' && r.muter === muter && r.target === target && r.requester === requester && (r.helper || null) === (helper || null));
    if (dup) { toast('已经有人在申请了'); return false; }
    const req = {
      id: 'mr' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      muter: muter, target: target, requester: requester, helper: helper || null,
      status: 'pending', at: Date.now()
    };
    convo.requests.push(req);
    putConvo(kind, ctx.id, convo);
    sys(kind, requestDesc(kind, req));
    touch();
    return true;
  }

  function decideRequest(kind, requestId, approve, simulated) {
    const ctx = contextFor(kind);
    const convo = getConvo(kind, ctx.id, false);
    const r = convo.requests.find(x => x.id === requestId);
    if (!r || r.status !== 'pending') return false;
    if (!simulated && r.muter !== 'me') { toast('只有禁言你的人能处理这个申请'); return false; }
    r.status = approve ? 'accepted' : 'rejected';
    r.decidedBy = simulated ? r.muter : 'me';
    r.decidedAt = Date.now();
    if (approve) delete convo.mutes[relKey(r.muter, r.target)];
    putConvo(kind, ctx.id, convo);
    if (r.muter === 'me') sys(kind, '你 已' + (approve ? '同意' : '拒绝') + ' ' + requestPhrase(kind, r));
    else sys(kind, nameOf(kind, r.muter) + ' 已' + (approve ? '同意' : '拒绝') + ' ' + requestPhrase(kind, r));
    touch();
    return true;
  }

  function isMeMuted(kind, id) {
    const c = getConvo(kind, id, false);
    return allActiveMutes(c).some(r => r.target === 'me');
  }

  function isContactMuted(cid) {
    const ctx = contextFor('private');
    const c = getConvo('private', ctx.id, false);
    return !!activeRelation(c, 'me', cid);
  }

  function isGroupMemberMuted(gid, cid) {
    const c = getConvo('group', gid, false);
    return !!activeRelation(c, 'me', cid);
  }

  function blockIfMeMuted(kind) {
    const ctx = contextFor(kind);
    if (!isMeMuted(kind, ctx.id)) return false;
    toast('你已被禁言，暂时无法发言');
    return true;
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }

  function btn(text, cls, fn) {
    const b = el('button', 'cm-btn' + (cls ? ' ' + cls : ''), text);
    b.type = 'button';
    b.addEventListener('click', function (e) { e.stopPropagation(); if (fn) fn(); });
    return b;
  }

  function addActions(parent, actions) {
    const box = el('div', 'cm-actions');
    actions.forEach(a => box.appendChild(btn(a.text, a.cls, a.fn)));
    parent.appendChild(box);
  }

  function renderMember(kind, member) {
    const ctx = contextFor(kind);
    const convo = getConvo(kind, ctx.id, false);
    const row = el('div', 'cm-member');
    const main = el('div', 'cm-member-main');
    main.appendChild(el('div', 'cm-member-name', member.name));
    const iMuted = activeRelation(convo, 'me', member.id);
    const mutedMe = activeRelation(convo, member.id, 'me');
    const states = [];
    if (iMuted) states.push('已被你禁言');
    if (mutedMe) states.push('已禁言你');
    if (!states.length) states.push('发言正常');
    const state = el('div', 'cm-member-state' + ((iMuted || mutedMe) ? ' bad' : ''), states.join(' · '));
    main.appendChild(state);
    row.appendChild(main);
    const actions = [];
    if (iMuted) {
      actions.push({ text: '解除禁言', cls: 'primary', fn: () => unmute(kind, 'me', member.id) });
    }
    if (mutedMe) {
      actions.push({ text: '申请解除', cls: 'primary', fn: () => applyUnmute(kind, member.id, 'me', 'me', null) });
      actions.push({ text: '强制解除', cls: 'danger', fn: () => forceUnmute(kind, member.id) });
    }
    if (!iMuted && !mutedMe) actions.push({ text: '禁言TA', cls: 'danger', fn: () => mute(kind, 'me', member.id) });
    if (actions.length) addActions(row, actions);
    return row;
  }

  function renderRequest(kind, r) {
    const box = el('div', 'cm-request');
    box.appendChild(el('div', '', requestDesc(kind, r)));
    if (r.status === 'pending') {
      const acts = el('div', 'cm-request-actions');
      if (r.muter === 'me') {
        acts.appendChild(btn('同意', 'primary', () => decideRequest(kind, r.id, true, false)));
        acts.appendChild(btn('拒绝', 'danger', () => decideRequest(kind, r.id, false, false)));
      } else if (r.target === 'me') {
        acts.appendChild(btn('模拟对方同意', 'ghost', () => decideRequest(kind, r.id, true, true)));
        acts.appendChild(btn('模拟对方拒绝', 'ghost', () => decideRequest(kind, r.id, false, true)));
      }
      if (acts.childNodes.length) box.appendChild(acts);
    } else {
      const label = r.status === 'accepted' ? '已同意' : (r.status === 'rejected' ? '已拒绝' : '已取消');
      box.appendChild(el('div', 'cm-member-state', label));
    }
    return box;
  }

  function simulateIncomingMute(kind) {
    const members = membersFor(kind);
    const ctx = contextFor(kind);
    const convo = getConvo(kind, ctx.id, false);
    const target = members.find(m => !activeRelation(convo, m.id, 'me'));
    if (!target) { toast('当前成员都已经禁言过你了'); return; }
    mute(kind, target.id, 'me');
  }

  function simulateHelperRequest(kind) {
    const members = membersFor(kind);
    const ctx = contextFor(kind);
    const convo = getConvo(kind, ctx.id, false);
    const rel = allActiveMutes(convo).find(r => r.target === 'me' && r.muter !== 'me');
    if (!rel) { toast('当前没有被成员禁言'); return; }
    const helper = members.find(m => m.id !== rel.muter);
    if (!helper) { toast('没有其他成员可以代申请'); return; }
    applyUnmute(kind, rel.muter, 'me', helper.id, helper.id);
  }

  function renderPanel(kind) {
    if (!panelBody) return;
    panelBody.innerHTML = '';
    const ctx = contextFor(kind);
    const convo = getConvo(kind, ctx.id, false);
    const members = membersFor(kind);
    const mutedMe = allActiveMutes(convo).filter(r => r.target === 'me');
    const iMuted = allActiveMutes(convo).filter(r => r.muter === 'me');

    const status = el('div', 'cm-status' + (mutedMe.length ? ' is-muted' : ''));
    if (mutedMe.length) status.textContent = '你当前被 ' + mutedMe.map(r => nameOf(kind, r.muter)).join('、') + ' 禁言，无法在' + scopeWord(kind) + '发言。';
    else if (iMuted.length) status.textContent = '你已禁言 ' + iMuted.map(r => nameOf(kind, r.target)).join('、') + '。';
    else status.textContent = '当前聊天发言正常。';
    panelBody.appendChild(status);

    panelBody.appendChild(el('div', 'cm-section-title', kind === 'group' ? '群成员' : '当前联系人'));
    if (!members.length) panelBody.appendChild(el('div', 'cm-empty', '没有可管理的联系人'));
    members.forEach(m => panelBody.appendChild(renderMember(kind, m)));

    const requests = convo.requests.slice().sort((a, b) => (b.at || 0) - (a.at || 0));
    panelBody.appendChild(el('div', 'cm-section-title', '解除禁言申请'));
    if (!requests.length) panelBody.appendChild(el('div', 'cm-empty', '暂无解除申请'));
    else requests.slice(0, 8).forEach(r => panelBody.appendChild(renderRequest(kind, r)));

    const details = el('details', 'cm-test');
    details.appendChild(el('summary', '', '联调演练（模拟对方操作）'));
    const acts = el('div', 'cm-test-actions');
    if (!mutedMe.length) acts.appendChild(btn(kind === 'group' ? '模拟成员禁言我' : '模拟 TA 禁言我', 'ghost', () => simulateIncomingMute(kind)));
    iMuted.forEach(r => {
      acts.appendChild(btn('模拟 ' + nameOf(kind, r.target) + ' 申请解除', 'ghost', () => applyUnmute(kind, 'me', r.target, r.target, null)));
      const helper = members.find(m => m.id !== r.target && m.id !== 'me');
      if (helper) acts.appendChild(btn('模拟 ' + nameOf(kind, helper.id) + ' 帮 ' + nameOf(kind, r.target) + ' 申请解除', 'ghost', () => applyUnmute(kind, 'me', r.target, helper.id, helper.id)));
    });
    if (kind === 'group' && mutedMe.length) acts.appendChild(btn('模拟其他成员代申请', 'ghost', () => simulateHelperRequest(kind)));
    if (!acts.childNodes.length) acts.appendChild(el('div', 'cm-member-state', '暂无可模拟的操作'));
    details.appendChild(acts);
    panelBody.appendChild(details);
  }

  function updateButtons() {
    try {
      const p = document.getElementById('chat-mute-btn');
      const pc = contextFor('private');
      if (p) p.classList.toggle('is-muted', isMeMuted('private', pc.id));
    } catch (e) {}
    try {
      const g = document.getElementById('gc-mute-btn');
      const gc = contextFor('group');
      if (g) g.classList.toggle('is-muted', isMeMuted('group', gc.id));
    } catch (e) {}
  }

  function openPanel(kind) {
    currentPanelKind = kind === 'group' ? 'group' : 'private';
    renderPanel(currentPanelKind);
    if (panel) panel.hidden = false;
  }

  function closePanel() { if (panel) panel.hidden = true; }

  function bindButton(id, kind) {
    const b = document.getElementById(id);
    if (!b) return;
    b.addEventListener('click', function (e) { e.stopPropagation(); openPanel(kind); });
    b.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); openPanel(kind); }
    });
  }

  window.ChatMute = {
    isMeMuted: isMeMuted,
    isContactMuted: isContactMuted,
    isGroupMemberMuted: isGroupMemberMuted,
    blockIfMeMuted: blockIfMeMuted,
    open: openPanel,
    close: closePanel,
    refresh: touch,
    mute: mute,
    unmute: unmute,
    forceUnmute: forceUnmute,
    applyUnmute: applyUnmute,
    decideRequest: decideRequest,
    getState: loadState
  };

  window.__chatMuteTest = {
    state: loadState,
    muteMe: function (kind) { return simulateIncomingMute(kind || 'private'); },
    muteContact: function (id, kind) { return mute(kind || 'private', 'me', id); },
    applySelf: function (kind) {
      const k = kind || 'private';
      const ctx = contextFor(k);
      const c = getConvo(k, ctx.id, false);
      const r = allActiveMutes(c).find(x => x.target === 'me' && x.muter !== 'me');
      return r ? applyUnmute(k, r.muter, 'me', 'me', null) : false;
    },
    simulateContactRequest: function (kind) {
      const k = kind || 'private';
      const ctx = contextFor(k);
      const c = getConvo(k, ctx.id, false);
      const r = allActiveMutes(c).find(x => x.muter === 'me' && x.target !== 'me');
      return r ? applyUnmute(k, 'me', r.target, r.target, null) : false;
    },
    decide: function (id, approve, simulated) { return decideRequest(currentPanelKind, id, !!approve, !!simulated); }
  };

  bindButton('chat-mute-btn', 'private');
  bindButton('gc-mute-btn', 'group');
  if (closeBtn) closeBtn.addEventListener('click', function (e) { e.stopPropagation(); closePanel(); });
  document.addEventListener('click', function (e) {
    if (!panel || panel.hidden) return;
    if (panel.contains(e.target)) return;
    const pb = document.getElementById('chat-mute-btn');
    const gb = document.getElementById('gc-mute-btn');
    if ((pb && (e.target === pb || pb.contains(e.target))) || (gb && (e.target === gb || gb.contains(e.target)))) return;
    closePanel();
  });
  document.addEventListener('mochi-fg-resume', touch);
  window.addEventListener('storage', function (e) {
    if (e.key && e.key.indexOf(STORE_KEY) >= 0) touch();
  });

  touch();
  if (window.__mochiLoaded) window.__mochiLoaded.push('chat-mute.js');
})();
