/* Optional Friends interface. All user-provided text is rendered as text. */
(() => {
  'use strict';
  const root = window;
  function boot() {
    if (root.MetronFriendsUI || !root.MetronFriends) return;
    const api = root.MetronFriends;
    const core = root.MetronFriendsCore;
    const byId = id => document.getElementById(id);
    const el = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };
    const button = (label, action, className = 'mf-btn') => {
      const node = el('button', className, label);
      node.type = 'button';
      node.addEventListener('click', action);
      return node;
    };
    const icon = () => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '1.6');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true');
      for (const d of ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M22 21v-2a4 4 0 0 0-3-3.87', 'M16 3.13a4 4 0 0 1 0 7.75']) {
        const path = document.createElementNS(svg.namespaceURI, 'path');
        path.setAttribute('d', d); svg.append(path);
      }
      const circle = document.createElementNS(svg.namespaceURI, 'circle');
      circle.setAttribute('cx', '9'); circle.setAttribute('cy', '7'); circle.setAttribute('r', '4'); svg.append(circle);
      return svg;
    };
    let snap = { phase: 'idle', user: null, profile: null, friends: [], connections: [], busy: false, deviceSharing: false };
    let pending = false, localMessage = '', lastUid = null, invitationURL = '', tick = null, returnFocus = null;
    let summaryNodes = [];
    let requestSignature = '', friendsSignature = '';

    const navButton = button('', () => open(), 'side-link mf-nav-button');
    navButton.id = 'mtFriendsOpen'; navButton.title = 'Friends';
    navButton.setAttribute('aria-haspopup', 'dialog');
    navButton.setAttribute('aria-controls', 'mtFriendsDialog');
    navButton.append(icon(), el('span', '', 'Friends'));
    const badge = el('span', 'mf-nav-badge'); badge.hidden = true;
    navButton.append(badge);
    const settings = byId('settingsShortcut');
    if (settings) settings.before(navButton);
    else document.querySelector('.sidebar-navigation')?.append(navButton);

    const dialog = el('dialog', 'mf-dialog'); dialog.id = 'mtFriendsDialog';
    dialog.setAttribute('aria-labelledby', 'mtFriendsTitle');
    dialog.setAttribute('aria-describedby', 'mtFriendsDescription');
    const head = el('header', 'mf-head');
    const heading = el('div');
    heading.append(el('p', 'mf-eyebrow', 'FRIENDS'));
    const title = el('h2', '', 'Focus with friends.'); title.id = 'mtFriendsTitle';
    const description = el('p', 'mf-muted', 'A little company. Your own pace.'); description.id = 'mtFriendsDescription';
    heading.append(title, description);
    const close = button('×', () => dialog.close(), 'mf-close'); close.id = 'mtFriendsClose'; close.setAttribute('aria-label', 'Close Friends');
    head.append(heading, close);
    const body = el('div', 'mf-body');
    const notice = el('p', 'mf-notice'); notice.id = 'mtFriendsStatus'; notice.hidden = true;
    notice.setAttribute('role', 'status'); notice.setAttribute('aria-live', 'polite');
    const loading = el('p', 'mf-loading', 'Connecting to Friends…'); loading.hidden = true;
    const inviteNotice = el('section', 'mf-invite-notice'); inviteNotice.hidden = true;
    const inviteHeading = el('h3');
    const inviteDescription = el('p', 'mf-muted');
    const inviteAccept = button('Send friend request', () => run(() => api.requestFriend(snap.invite.token)), 'mf-btn mf-primary');
    inviteAccept.id = 'mtFriendsAcceptInvite';
    inviteNotice.append(inviteHeading, inviteDescription, inviteAccept);
    const signedOut = el('section', 'mf-welcome');
    const welcomeIcon = el('div', 'mf-welcome-icon'); welcomeIcon.append(icon());
    const welcomeTitle = el('h3', '', 'Make time, together.');
    const welcomeDescription = el('p', '', 'Connect with people you know and see each other’s recorded time today and this week.');
    const signIn = button('Continue with Google', () => run(() => api.signIn()), 'mf-btn mf-primary'); signIn.id = 'mtFriendsSignIn';
    const disclosure = el('p', 'mf-disclosure', 'Friends uses Google sign-in and Firebase. Your shared name, friend connections and chosen time totals are stored online. Time sharing starts off. Your plans, notes and habits stay on this device.');
    signedOut.append(welcomeIcon, welcomeTitle, welcomeDescription, signIn, disclosure);

    const signedIn = el('div', 'mf-signed-in'); signedIn.hidden = true;
    const ownCard = el('section', 'mf-own-card');
    const ownHead = el('div', 'mf-own-head');
    const ownTitles = el('div');
    const signedInAs = el('p', 'mf-muted'); signedInAs.id = 'mtFriendsIdentity';
    ownTitles.append(el('h3', '', 'Your shared time'), signedInAs);
    const toggleLabel = el('label', 'mf-sharing-toggle');
    const sharing = el('input'); sharing.type = 'checkbox'; sharing.id = 'mtFriendsSharing';
    sharing.setAttribute('aria-describedby', 'mtFriendsSharingNote');
    const switchTrack = el('span', 'mf-switch'); switchTrack.setAttribute('aria-hidden', 'true');
    toggleLabel.append(sharing, switchTrack, el('span', '', 'Share this device’s times'));
    sharing.addEventListener('change', () => {
      const enabled = sharing.checked;
      run(() => api.setProfile({ sharing: enabled }));
    });
    ownHead.append(ownTitles, toggleLabel);
    const sharingNote = el('p', 'mf-muted'); sharingNote.id = 'mtFriendsSharingNote';
    const ownStats = el('div', 'mf-own-stats');
    ownCard.append(ownHead, sharingNote, ownStats);

    const actions = el('section', 'mf-actions');
    const invitationHeading = el('div');
    invitationHeading.append(el('h3', '', 'Your circle'), el('p', 'mf-muted', 'Invite a friend. You both choose who to connect with.'));
    const inviteButton = button('Invite a friend', () => run(async () => {
      const result = await api.createInvite();
      invitationURL = typeof result === 'string' ? result : result?.url || result?.link || '';
      if (!invitationURL) throw new Error('The invitation could not be created. Please try again.');
      invitationLink.value = invitationURL;
      linkBox.hidden = false;
      localMessage = 'Invitation ready. Send the link to someone you know.';
      return result;
    }), 'mf-btn mf-primary'); inviteButton.id = 'mtFriendsInvite';
    actions.append(invitationHeading, inviteButton);
    const linkBox = el('div', 'mf-link-box'); linkBox.hidden = true;
    const linkLabel = el('label', 'mf-field-label', 'Your invitation link'); linkLabel.htmlFor = 'mtFriendsInviteLink';
    const linkRow = el('div', 'mf-input-row');
    const invitationLink = el('input'); invitationLink.type = 'text'; invitationLink.id = 'mtFriendsInviteLink'; invitationLink.readOnly = true;
    invitationLink.addEventListener('click', () => invitationLink.select());
    const copyLink = button('Copy link', async () => {
      try {
        await navigator.clipboard.writeText(invitationLink.value);
        localMessage = 'Invitation link copied.';
      } catch (_) {
        invitationLink.focus(); invitationLink.select();
        localMessage = 'Select and copy the invitation link above.';
      }
      renderNotice();
    }); copyLink.id = 'mtFriendsCopyInvite';
    linkRow.append(invitationLink, copyLink);
    linkBox.append(linkLabel, linkRow, el('p', 'mf-muted', 'Your friend signs in and sends a request. Accept it here to connect.'));

    const pasteDetails = el('details', 'mf-paste');
    pasteDetails.append(el('summary', '', 'Have an invitation?'));
    const pasteForm = el('form', 'mf-input-row');
    const pasteInput = el('input'); pasteInput.id = 'mtFriendsPasteInvite'; pasteInput.type = 'text'; pasteInput.required = true;
    pasteInput.maxLength = 2048; pasteInput.placeholder = 'Paste an invitation link'; pasteInput.setAttribute('aria-label', 'Invitation link or code');
    const requestButton = el('button', 'mf-btn', 'Send request'); requestButton.type = 'submit'; requestButton.id = 'mtFriendsSendRequest';
    pasteForm.append(pasteInput, requestButton); pasteDetails.append(pasteForm);
    pasteForm.addEventListener('submit', event => {
      event.preventDefault();
      let token;
      try { token = parseInvitation(pasteInput.value); }
      catch (error) { localMessage = error.message; renderNotice(true); return; }
      run(async () => { await api.requestFriend(token); pasteInput.value = ''; pasteDetails.open = false; });
    });
    const requests = el('section', 'mf-requests'); requests.hidden = true;
    const requestTitle = el('h3', '', 'Friend requests');
    const requestList = el('div', 'mf-request-list'); requestList.id = 'mtFriendsRequests';
    requests.append(requestTitle, requestList);
    const friendList = el('div', 'mf-friend-grid'); friendList.id = 'mtFriendsList'; friendList.setAttribute('aria-label', 'Your friends');
    const empty = el('div', 'mf-empty'); empty.append(el('strong', '', 'Room for your first friend.'), el('p', '', 'Create an invitation above, or paste a link someone sent you.'));
    const timeNote = el('p', 'mf-time-note', 'Recorded time includes timed focus, tiny starts and manually logged work. It measures elapsed time, not verified attention. Dates follow each person’s local calendar.');

    const settingsDetails = el('details', 'mf-settings'); settingsDetails.id = 'mtFriendsSettings';
    settingsDetails.append(el('summary', '', 'Account & sharing'));
    const settingsBody = el('div', 'mf-settings-body');
    const nameForm = el('form', 'mf-name-form');
    const nameLabel = el('label', 'mf-field-label', 'Name your friends see'); nameLabel.htmlFor = 'mtFriendsName';
    const nameRow = el('div', 'mf-input-row');
    const name = el('input'); name.type = 'text'; name.id = 'mtFriendsName'; name.required = true; name.maxLength = 40; name.autocomplete = 'nickname';
    const saveName = el('button', 'mf-btn', 'Save name'); saveName.type = 'submit'; saveName.id = 'mtFriendsSaveName';
    nameRow.append(name, saveName); nameForm.append(nameLabel, nameRow);
    nameForm.addEventListener('submit', event => {
      event.preventDefault();
      const value = name.value.trim();
      if (!value) { localMessage = 'Choose a name your friends will recognise.'; renderNotice(true); name.focus(); return; }
      run(() => api.setProfile({ name: value }));
    });
    const stopOtherDevice = button('Stop all sharing', () => run(() => api.setProfile({ sharing: false })), 'mf-btn'); stopOtherDevice.hidden = true; stopOtherDevice.id = 'mtFriendsStopSharing';
    const privacyText = el('p', 'mf-muted', 'Your Google account identifies you to Firebase. Friends see your chosen name and shared totals. Turning sharing off blocks future access to your totals; it cannot erase a copy someone already saved.');
    const accountActions = el('div', 'mf-account-actions');
    const revokeInvites = button('Revoke invitation links', () => run(async () => {
      await api.revokeInvites(); invitationURL = ''; invitationLink.value = ''; linkBox.hidden = true;
      localMessage = 'Invitation links revoked. Existing friends stay connected.';
    }), 'mf-btn'); revokeInvites.id = 'mtFriendsRevokeInvites';
    const signOut = button('Sign out', () => run(() => api.signOut()), 'mf-btn'); signOut.id = 'mtFriendsSignOut';
    const deleteToggle = button('Delete Friends data', () => { deleteConfirm.hidden = !deleteConfirm.hidden; if (!deleteConfirm.hidden) confirmDelete.focus(); }, 'mf-btn mf-danger'); deleteToggle.id = 'mtFriendsDelete';
    accountActions.append(revokeInvites, signOut, deleteToggle);
    const deleteConfirm = el('div', 'mf-delete-confirm'); deleteConfirm.hidden = true;
    deleteConfirm.append(el('p', '', 'Delete your shared profile, invitations, friend connections and time summaries? Your local planner stays on this device. Your Firebase sign-in identity will remain.'));
    const deleteButtons = el('div', 'mf-account-actions');
    const cancelDelete = button('Keep my data', () => { deleteConfirm.hidden = true; deleteToggle.focus(); });
    const confirmDelete = button('Delete shared data', () => run(async () => {
      await api.deleteSharedData(); deleteConfirm.hidden = true; localMessage = 'Friends data deleted. Your local planner is still here.';
    }), 'mf-btn mf-danger'); confirmDelete.id = 'mtFriendsConfirmDelete';
    deleteButtons.append(cancelDelete, confirmDelete); deleteConfirm.append(deleteButtons);
    settingsBody.append(nameForm, stopOtherDevice, privacyText, accountActions, deleteConfirm); settingsDetails.append(settingsBody);
    signedIn.append(ownCard, actions, linkBox, pasteDetails, requests, friendList, empty, timeNote, settingsDetails);
    const retry = button('Try again', () => run(() => typeof api.refresh === 'function' ? api.refresh() : api.init()), 'mf-btn'); retry.id = 'mtFriendsRetry'; retry.hidden = true;
    const recoverySignOut = button('Sign out', () => run(() => api.signOut()), 'mf-btn'); recoverySignOut.id = 'mtFriendsRecoverySignOut'; recoverySignOut.hidden = true;
    const recoveryActions = el('div', 'mf-account-actions'); recoveryActions.append(retry, recoverySignOut);
    body.append(notice, loading, inviteNotice, signedOut, signedIn, recoveryActions);
    dialog.append(head, body); document.body.append(dialog);

    function parseInvitation(value) {
      const raw = String(value || '').trim();
      if (/^[a-f0-9]{32}$/i.test(raw)) return raw.toLowerCase();
      try {
        const url = new URL(raw);
        const here = new URL(location.href);
        const path = p => p.replace(/index\.html$/i, '').replace(/\/$/, '');
        if (url.origin !== here.origin || path(url.pathname) !== path(here.pathname)) throw new Error();
        const token = new URLSearchParams(url.hash.slice(1)).get('friend');
        if (/^[a-f0-9]{32}$/i.test(token || '')) return token.toLowerCase();
      } catch (_) {}
      throw new Error('Paste a Metron invitation link or its 32-character invitation code.');
    }

    function timestamp(value) {
      if (typeof value === 'number' && Number.isFinite(value)) return value;
      if (value && typeof value.toMillis === 'function') return value.toMillis();
      if (value && Number.isFinite(value.seconds)) return value.seconds * 1000;
      return 0;
    }
    function localKey(date = new Date()) {
      return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
    }
    function weekKey() {
      const d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return localKey(d);
    }
    function dateLabel(key) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(key || ''))) return 'Last shared day';
      const d = new Date(key + 'T12:00:00');
      if (!Number.isFinite(d.getTime())) return 'Last shared day';
      return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    }
    function duration(value) {
      if (core?.formatDuration) return core.formatDuration(value);
      const mins = Math.max(0, Math.floor((Number(value) || 0) / 60000));
      return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
    }
    function updatedLabel(value) {
      const date = timestamp(value);
      if (!date) return 'Waiting for the first update';
      const delta = Math.max(0, Date.now() - date);
      if (delta < 60000) return 'Updated just now';
      if (delta < 3600000) return `Updated ${Math.floor(delta / 60000)}m ago`;
      if (delta < 86400000) return `Updated ${Math.floor(delta / 3600000)}h ago`;
      return 'Updated ' + new Date(date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    }
    function metric(label, value) {
      const node = el('div', 'mf-metric'); const caption = el('span', '', label); const amount = el('strong', '', value);
      node.append(caption, amount); return { node, caption, amount };
    }
    function summaryView(summary, parent, liveBadge) {
      const metrics = el('div', 'mf-metrics');
      const day = metric('Today', '—'), week = metric('This week', '—'); metrics.append(day.node, week.node);
      const updated = el('p', 'mf-updated');
      const extra = el('p', 'mf-manual');
      parent.append(metrics, updated, extra);
      summaryNodes.push({ summary, day, week, updated, extra, liveBadge });
    }
    function renderTimes() {
      for (const entry of summaryNodes) {
        const s = entry.summary;
        if (!s) continue;
        const totals = core?.displayTotals ? core.displayTotals(s, Date.now()) : {
          todayMs: (s.today?.focusMs || 0) + (s.today?.manualMs || 0) + (s.today?.entryMs || 0),
          weekMs: (s.week?.focusMs || 0) + (s.week?.manualMs || 0) + (s.week?.entryMs || 0), active: false
        };
        entry.day.caption.textContent = s.today?.date === localKey() ? 'Today' : dateLabel(s.today?.date);
        entry.week.caption.textContent = s.week?.start === weekKey() ? 'This week' : `Week of ${dateLabel(s.week?.start)}`;
        entry.day.amount.textContent = duration(totals.todayMs);
        entry.week.amount.textContent = duration(totals.weekMs);
        entry.updated.textContent = updatedLabel(s.updatedAt);
        if (s.timezone) entry.updated.title = `Calendar timezone: ${s.timezone}`;
        const manual = Number(s.today?.manualMs) || 0;
        entry.extra.hidden = manual <= 0;
        entry.extra.textContent = manual > 0 ? `${duration(manual)} logged manually that day` : '';
        if (entry.liveBadge) {
          entry.liveBadge.hidden = !totals.active;
          entry.liveBadge.textContent = 'Timer running';
        }
      }
    }
    function renderNotice(isError = false) {
      const message = localMessage || snap.message || '';
      notice.hidden = !message;
      notice.textContent = message;
      notice.classList.toggle('mf-error', isError || snap.phase === 'error' || !!snap.errorCode);
    }
    async function run(action) {
      if (pending || snap.busy) return;
      pending = true; localMessage = ''; render();
      try { await action(); }
      catch (error) { localMessage = snap.message || error?.message || 'That did not finish. Please try again.'; }
      finally { pending = false; render(); }
    }
    function connectionName(connection, incoming) {
      const value = incoming ? connection.fromName : connection.toName;
      return typeof value === 'string' && value.trim() ? value : 'Your friend';
    }
    function renderRequests() {
      const list = Array.isArray(snap.connections) ? snap.connections.filter(c => c.status === 'pending') : [];
      requests.hidden = !list.length;
      const sig = JSON.stringify([snap.user?.uid, list]);
      if (sig === requestSignature) return;
      requestSignature = sig; requestList.replaceChildren();
      for (const connection of list) {
        const incoming = connection.toUid === snap.user?.uid;
        const row = el('div', 'mf-request');
        const text = el('div'); text.append(el('strong', '', connectionName(connection, incoming)), el('span', 'mf-muted', incoming ? 'Would like to connect with you' : 'Waiting for acceptance'));
        const tools = el('div', 'mf-request-actions');
        if (incoming) tools.append(button('Accept', () => run(() => api.acceptFriend(connection.id)), 'mf-btn mf-primary'));
        tools.append(button(incoming ? 'Decline' : 'Cancel request', () => run(() => api.removeFriend(connection.id)), 'mf-btn'));
        row.append(text, tools); requestList.append(row);
      }
    }
    function renderFriends() {
      const list = Array.isArray(snap.friends) ? snap.friends : [];
      const sig = JSON.stringify([list, snap.ownSummary, snap.profile?.sharing, snap.deviceSharing]);
      empty.hidden = list.length > 0;
      timeNote.hidden = list.length === 0 && !snap.profile?.sharing;
      if (sig === friendsSignature) { renderTimes(); return; }
      friendsSignature = sig; summaryNodes = []; ownStats.replaceChildren(); friendList.replaceChildren();
      if (snap.profile?.sharing && snap.ownSummary) summaryView(snap.ownSummary, ownStats);
      for (const friend of list) {
        const card = el('article', 'mf-friend-card');
        const cardHead = el('div', 'mf-friend-head');
        const info = el('div', 'mf-friend-name');
        info.append(el('h3', '', friend.name || 'Your friend'));
        const live = el('span', 'mf-live'); live.hidden = true; info.append(live);
        const remove = button('Remove', () => {
          const connection = (snap.connections || []).find(c => c.status === 'accepted' && (c.fromUid === friend.uid || c.toUid === friend.uid));
          if (connection) run(() => api.removeFriend(connection.id));
        }, 'mf-text-btn');
        remove.setAttribute('aria-label', `Remove ${friend.name || 'friend'}`);
        cardHead.append(info, remove); card.append(cardHead);
        if (friend.sharing !== false && friend.summary) summaryView(friend.summary, card, live);
        else card.append(el('p', 'mf-unshared', friend.sharing === false ? 'Time sharing is off.' : 'No shared time yet.'));
        friendList.append(card);
      }
      renderTimes();
    }
    function render() {
      const user = snap.user;
      const ready = !!user && !!snap.profile;
      const busy = pending || !!snap.busy || snap.phase === 'loading';
      const incoming = (snap.connections || []).filter(c => c.status === 'pending' && c.toUid === user?.uid).length;
      badge.hidden = incoming === 0; badge.textContent = incoming > 9 ? '9+' : String(incoming);
      navButton.setAttribute('aria-label', incoming ? `Friends, ${incoming} pending requests` : 'Friends');
      if (lastUid !== (user?.uid || null)) {
        lastUid = user?.uid || null; invitationURL = ''; invitationLink.value = ''; linkBox.hidden = true;
        requestSignature = ''; friendsSignature = ''; deleteConfirm.hidden = true;
        summaryNodes = []; ownStats.replaceChildren(); requestList.replaceChildren(); friendList.replaceChildren();
        name.value = snap.profile?.name || user?.name || '';
      }
      signedOut.hidden = !!user;
      signedIn.hidden = !ready;
      loading.hidden = snap.phase !== 'loading' && !(user && !snap.profile && snap.phase !== 'error');
      retry.hidden = snap.phase !== 'error' && !snap.errorCode;
      recoverySignOut.hidden = !user || ready || snap.phase === 'loading';
      renderNotice();
      const invite = snap.invite;
      inviteNotice.hidden = !invite && !snap.pendingInviteToken;
      if (!inviteNotice.hidden) {
        const isSelf = invite?.ownerId && invite.ownerId === user?.uid;
        inviteHeading.textContent = isSelf ? 'This is your invitation.' : invite?.ownerName ? `${invite.ownerName} invited you.` : 'You have a Metron invitation.';
        inviteDescription.textContent = isSelf ? 'Send the link to someone you would like to connect with.' : invite?.expired ? 'This invitation has expired. Ask your friend for a new link.' : !user ? 'Sign in to send a friend request.' : 'Send a request. You will be connected after your friend accepts.';
        inviteAccept.hidden = !ready || !invite?.token || isSelf || !!invite?.expired;
      }
      if (ready) {
        const sharingHere = !!snap.profile.sharing && !!snap.deviceSharing;
        signedInAs.textContent = snap.profile.name || user.name || 'You';
        sharing.checked = sharingHere;
        sharingNote.textContent = sharingHere
          ? 'Sharing this device’s recorded times with accepted friends. Your plans and notes stay here.'
          : snap.profile.sharing
            ? 'Times are shared from another device. Turn this on to share this device instead; times are not merged.'
            : 'Only you can see your times. Turn sharing on when you are ready.';
        if (document.activeElement !== name) name.value = snap.profile.name || user.name || '';
        stopOtherDevice.hidden = !snap.profile.sharing;
        renderRequests(); renderFriends();
      }
      for (const control of body.querySelectorAll('button,input')) control.disabled = busy;
      if (ready) saveName.disabled = busy || !name.value.trim();
      dialog.setAttribute('aria-busy', String(busy));
    }
    async function open() {
      returnFocus = document.activeElement;
      if (typeof closeDesignMenu === 'function') closeDesignMenu();
      if (!dialog.open) dialog.showModal();
      render();
      if (!tick) tick = root.setInterval(() => { if (!document.hidden && dialog.open) renderTimes(); }, 1000);
      if (typeof api.setActive === 'function') api.setActive(true);
      if (snap.phase === 'idle') await run(() => api.init());
      else if (snap.phase === 'error') await run(() => api.refresh());
    }
    dialog.addEventListener('close', () => {
      if (tick) { root.clearInterval(tick); tick = null; }
      if (typeof api.setActive === 'function') api.setActive(false);
      const target = returnFocus?.isConnected && returnFocus.getClientRects().length ? returnFocus : byId('mobileMenu');
      target?.focus();
    });
    api.subscribe(value => { snap = value || snap; render(); });
    name.addEventListener('input', () => { saveName.disabled = pending || !!snap.busy || !name.value.trim(); });
    root.MetronFriendsUI = Object.freeze({ open, close: () => dialog.close(), render, parseInvitation });
    render();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
