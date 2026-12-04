// Sign-in and sync dialog.
import { html } from '../core/html.js';
import { t } from '../i18n/index.js';
import {
  sync, project, builtInProject, saveProject, login, loginWithGoogle, createNonce, signUp, logout, resolveConflicts,
  conflictCount, pendingCount, rejectedCount, needsSqlUpdate
} from '../services/sync.js';
import { exportBackup } from '../services/backup.js';
import { clientId } from '../services/drive.js';
import { language } from '../i18n/index.js';
import { openModal, closeModal, confirmDialog } from './modal.js';
import { toast } from './toast.js';
import { icon } from './icons.js';

/** What the account button in the header shows: an icon, a status colour and a description. */
export function syncLabel() {
  return { icon: sync.user ? 'user' : 'login', ...syncState() };
}

function syncState() {
  if (conflictCount()) return { tone: 'warn', text: t('sync.review') };
  if (needsSqlUpdate() || rejectedCount()) return { tone: 'warn', text: t('sync.attention') };
  switch (sync.status) {
    case 'ready': return pendingCount() ? { tone: 'busy', text: t('sync.pending', { n: pendingCount() }) } : { tone: 'ok', text: t('sync.upToDate') };
    case 'saving': case 'connecting': return { tone: 'busy', text: t('sync.syncing') };
    case 'error': return { tone: 'bad', text: t('sync.error') };
    case 'signedOut': return { tone: '', text: t('sync.signIn') };
    default: return { tone: '', text: t('sync.localOnly') };
  }
}

const projectFields = () => html`
  <div class="field"><label for="f-url">Supabase Project URL</label><input id="f-url" name="url" value="${project().url}" placeholder="https://your-project.supabase.co"></div>
  <div class="field"><label for="f-key">Supabase publishable / anon key</label><input id="f-key" name="key" value="${project().key}" placeholder="sb_publishable_…">
    <small>${t('account.keyHelp')}</small></div>
  <div><button type="button" class="btn sm" data-action="save-project">${icon('check')}${t('account.saveProject')}</button></div>`;

/** Google draws its own button. Needs the Google provider switched on in Supabase. */
async function drawGoogleButton() {
  const holder = document.getElementById('google-signin');
  const gsi = window.google?.accounts?.id;
  if (!holder) return;
  if (!gsi || !crypto.subtle || !navigator.onLine) {
    holder.textContent = t('account.googleUnavailable');
    return;
  }
  const nonce = await createNonce();
  gsi.initialize({
    client_id: clientId(),
    nonce: nonce.hashed,
    callback: async response => {
      try {
        await loginWithGoogle(response.credential, nonce.raw);
        closeModal();
        toast(t('toast.signedIn'));
      } catch (error) {
        showError(error.message);
      }
    }
  });
  gsi.renderButton(holder, {
    type: 'standard', theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with',
    locale: language(), width: Math.min(360, holder.clientWidth || 320)
  });
}

export function openAccount() {
  const configured = Boolean(project().url && project().key);
  const signedIn = Boolean(sync.user);
  const conflicts = conflictCount();
  const advanced = !builtInProject() && !signedIn;

  let body;
  if (signedIn) {
    body = html`<div class="banner">${icon('cloud')}<div><strong>${sync.user.email}</strong><br>${syncLabel().text}${sync.status === 'error' ? ` — ${sync.detail}` : ''}</div></div>
      ${needsSqlUpdate() ? html`<div class="banner warn">${icon('alert')}<div>${t('account.sqlUpdate')}</div></div>` : ''}
      ${rejectedCount() ? html`<div class="banner warn">${icon('alert')}<div>${t('account.rejected', { n: rejectedCount() })}</div></div>` : ''}
      ${conflicts ? html`<div class="banner warn">${icon('alert')}<div>${t('account.conflicts', { n: conflicts })}
        <div class="row"><button type="button" class="btn sm" data-action="use-cloud">${t('account.useCloud')}</button>
        <button type="button" class="btn sm" data-action="keep-mine">${t('account.keepMine')}</button></div></div></div>` : ''}
      <p class="muted">${t('account.what')}</p>`;
  } else {
    body = html`<p class="muted">${configured ? t('account.intro') : t('account.notConfigured')}</p>
      ${configured && clientId() ? html`<div id="google-signin" class="google-signin"></div><div class="divider"><span>${t('account.orEmail')}</span></div>` : ''}
      ${configured ? html`<div class="field"><label for="f-email">${t('account.email')}</label><input id="f-email" name="email" type="email" autocomplete="email"></div>
        <div class="field"><label for="f-password">${t('account.password')}</label><input id="f-password" name="password" type="password" autocomplete="current-password" minlength="6"></div>` : ''}
      ${advanced ? (configured ? html`<details><summary>${t('account.advanced')}</summary><div class="stack">${projectFields()}</div></details>` : projectFields()) : ''}`;
  }

  openModal({
    title: t('account.title'),
    body,
    actions: signedIn
      ? html`<button type="button" class="btn danger push" data-action="sign-out-wipe">${t('account.signOutWipe')}</button>
          <button type="button" class="btn" data-action="sign-out">${t('account.signOut')}</button>
          <button type="button" class="btn primary" data-action="close-modal">${t('common.done')}</button>`
      : configured ? html`<button type="button" class="btn push" data-action="sign-up">${t('account.create')}</button>
          <button type="submit" class="btn primary">${t('account.signIn')}</button>` : '',
    onSubmit: signedIn ? undefined : async form => {
      const { email, password } = credentials(form);
      if (!email || !password) return t('error.credentials');
      await login(email, password);
      toast(t('toast.signedIn'));
    }
  });
  if (!signedIn && configured) drawGoogleButton();
}

const credentials = form => ({ email: form.elements.email?.value.trim() || '', password: form.elements.password?.value || '' });
const showError = message => {
  const box = document.querySelector('#modal-root .form-error');
  if (box) box.textContent = message;
};

export const accountActions = {
  account: openAccount,
  'save-project': button => {
    const form = button.closest('form');
    if (!saveProject(form.elements.url.value, form.elements.key.value)) return showError(t('error.project'));
    toast(t('toast.saved'));
    openAccount();
  },
  'sign-up': async button => {
    const form = button.closest('form');
    const { email, password } = credentials(form);
    if (!email || password.length < 6) return showError(t('error.signUp'));
    button.disabled = true;
    try {
      const signedIn = await signUp(email, password);
      closeModal();
      toast(t(signedIn ? 'toast.signedIn' : 'toast.confirmEmail'));
    } catch (error) {
      button.disabled = false;
      showError(error.message);
    }
  },
  'sign-out': async () => {
    await logout();
    closeModal();
    toast(t('toast.signedOut'));
  },
  'sign-out-wipe': async () => {
    const ok = await confirmDialog({
      title: t('account.signOutWipe'),
      message: pendingCount() ? t('account.wipePending', { n: pendingCount() }) : t('account.wipeMessage'),
      confirm: t('account.signOutWipe')
    });
    if (!ok) return;
    await exportBackup();
    await logout({ wipe: true });
    toast(t('toast.signedOut'));
  },
  'use-cloud': () => resolve('remote'),
  'keep-mine': () => resolve('local')
};

async function resolve(choice) {
  const ok = await confirmDialog({
    title: t(choice === 'remote' ? 'account.useCloud' : 'account.keepMine'),
    message: t(choice === 'remote' ? 'account.useCloudMessage' : 'account.keepMineMessage'),
    confirm: t('common.continue'),
    danger: choice === 'remote'
  });
  if (!ok) return;
  try {
    await exportBackup(); // a backup must succeed before anything is replaced
    await resolveConflicts(choice);
    toast(t('toast.resolved'));
  } catch (error) {
    toast(error.message);
  }
}
