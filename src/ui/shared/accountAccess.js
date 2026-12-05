/**
 * Acceso y reautenticación de la entrada web. Los mensajes entre ventanas no transportan
 * contraseñas ni tokens; la identidad válida se comprueba mediante el servidor.
 */
(function () {
  'use strict';
  const host = document.getElementById('account-access');
  if (!host) return;
  const reauthentication =
    new URLSearchParams(location.search).get('reauth') === '1' && window.parent !== window;
  let mode = 'login';
  let busy = false;
  let emailVerification = false;
  let activeUser = null;
  let resendAt = 0;
  let channel;
  try {
    channel = new BroadcastChannel('mibolsillo-account-session-v1');
  } catch {
    channel = null;
  }
  host.innerHTML = `<section class="account-card" aria-labelledby="account-title">
    <div class="account-brand"><span aria-hidden="true">❖</span> MiBolsillo</div>
    <p class="account-tagline">Tus finanzas personales y tu negocio, en su lugar.</p>
    <h1 id="account-title">Iniciar sesión</h1>
    <p id="account-description" class="account-description"></p>
    <p id="account-step" class="account-step" hidden></p>
    <form id="account-form">
      <label id="account-name-label" hidden>Nombre completo<input id="account-name" name="nombre" autocomplete="name" maxlength="100"></label>
      <label>Correo electrónico<input id="account-email" name="email" type="email" autocomplete="username" maxlength="254" placeholder="nombre@correo.com" autocapitalize="none" spellcheck="false" required></label>
      <label id="account-code-label" hidden>Código de verificación<input id="account-code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6"></label>
      <p id="account-code-note" role="status" aria-live="polite" hidden></p>
      <label><span id="account-password-label">Contraseña</span><input id="account-password" name="password" type="password" autocomplete="current-password" aria-describedby="account-password-help" maxlength="128" required></label>
      <p id="account-password-help" class="account-help" hidden>Usa entre 8 y 128 caracteres. Puedes escribir una frase larga que recuerdes.</p>
      <label id="account-confirm-label" hidden>Confirmar contraseña<input id="account-confirm" name="confirm" type="password" autocomplete="new-password" maxlength="128"></label>
      <label id="account-show-label" class="account-show-password"><input id="account-show" type="checkbox"> Mostrar contraseña</label>
      <p class="account-error" id="account-error" role="alert" hidden></p>
      <p class="account-success" id="account-success" role="status" hidden></p>
      <button id="account-submit" class="account-primary" type="submit">Iniciar sesión</button>
    </form>
    <button id="account-toggle" class="account-link" type="button">Crear cuenta</button>
    <button id="account-forgot" class="account-link" type="button" hidden>Olvidé mi contraseña</button>
    <button id="account-resend" class="account-link" type="button" hidden>Reenviar código</button>
    <button id="account-change-email" class="account-link" type="button" hidden>Cambiar correo</button>
    <button id="account-retry" class="account-link" type="button" hidden>Reintentar conexión</button>
    <p class="account-note">${window.MiBolsilloApi?.remote ? 'Los datos se guardan en tu cuenta del servidor. Necesitas Internet para consultar y guardar.' : 'Los datos se guardan en el servidor de esta instalación.'}</p>
  </section>`;
  const form = host.querySelector('#account-form');
  const field = (name) => host.querySelector('#account-' + name);
  const errorBox = field('error');
  const submit = field('submit');
  const toggle = field('toggle');
  const retry = field('retry');

  function message(text) {
    errorBox.textContent = text || '';
    errorBox.hidden = !text;
  }
  function updateResend() {
    const remaining = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
    field('resend').disabled = busy || remaining > 0;
    field('resend').textContent = remaining
      ? `Reenviar código (${remaining} s)`
      : 'Reenviar código';
  }
  function pending(value) {
    busy = value;
    form.setAttribute('aria-busy', String(value));
    submit.disabled =
      toggle.disabled =
      retry.disabled =
      field('forgot').disabled =
      field('change-email').disabled =
        value;
    form.querySelectorAll('input').forEach((input) => {
      input.disabled = value;
    });
    updateResend();
    if (!value && ['forgot', 'reset'].includes(mode) && !emailVerification) submit.disabled = true;
    submit.textContent = value
      ? ['register', 'forgot'].includes(mode)
        ? 'Enviando solicitud…'
        : 'Procesando…'
      : {
          login: 'Iniciar sesión',
          register: emailVerification ? 'Enviar código de verificación' : 'Crear cuenta',
          'verify-register': 'Verificar y crear cuenta',
          forgot: 'Enviar código de recuperación',
          reset: 'Guardar nueva contraseña',
        }[mode];
  }
  function setMode(next) {
    mode = next;
    const creating = ['register', 'verify-register'].includes(mode);
    const hasCode = ['verify-register', 'reset'].includes(mode);
    field('title').textContent = {
      login: 'Iniciar sesión',
      register: 'Crear cuenta',
      'verify-register': 'Verificar correo',
      forgot: 'Recuperar contraseña',
      reset: 'Nueva contraseña',
    }[mode];
    host.dataset.mode = mode;
    field('description').textContent = {
      login: 'Bienvenido. Accede a tus finanzas con tu correo y contraseña.',
      register: 'Crea tu espacio para organizar tu dinero y tu negocio.',
      'verify-register': 'Introduce el código que enviamos a tu correo para confirmar tu cuenta.',
      forgot: emailVerification
        ? 'Escribe el correo de tu cuenta. Recibirás un código para elegir una nueva contraseña.'
        : 'La recuperación por correo aún no está habilitada en esta instalación. Contacta al administrador para activar el envío de códigos.',
      reset: 'Escribe el código de seis dígitos y elige tu nueva contraseña.',
    }[mode];
    field('step').hidden = mode === 'login' || (mode === 'register' && !emailVerification);
    field('step').textContent = hasCode
      ? 'Paso 2 de 2 · Verifica tu correo'
      : 'Paso 1 de 2 · Datos de tu cuenta';
    field('email').readOnly = hasCode;
    field('change-email').hidden = !hasCode;
    field('password-label').textContent = mode === 'reset' ? 'Nueva contraseña' : 'Contraseña';
    field('password-help').hidden = !(creating || mode === 'reset');
    field('show-label').hidden = mode === 'forgot';
    field('show').checked = false;
    field('password').type = field('confirm').type = 'password';
    field('success').hidden = true;
    field('name-label').hidden = !creating;
    field('name').required = creating;
    field('confirm-label').hidden = !(creating || mode === 'reset');
    field('confirm').required = creating || mode === 'reset';
    field('password').closest('label').hidden = mode === 'forgot';
    field('password').required = mode !== 'forgot';
    field('password').minLength = creating || mode === 'reset' ? 8 : 1;
    field('password').autocomplete =
      creating || mode === 'reset' ? 'new-password' : 'current-password';
    field('code-label').hidden = !hasCode;
    field('code').required = hasCode;
    field('code').value = '';
    field('code-note').hidden = !hasCode;
    field('code-note').textContent = hasCode
      ? 'Revisa tu correo y la carpeta de spam. El código caduca en 10 minutos. Puedes solicitar otro después de un minuto.'
      : '';
    field('resend').hidden = !hasCode;
    field('forgot').hidden = !['login', 'register'].includes(mode);
    field('forgot').textContent = 'Recuperar contraseña';
    toggle.textContent = mode === 'login' ? 'Crear cuenta' : 'Volver a iniciar sesión';
    pending(false);
    message('');
  }
  async function sendCode(purpose) {
    const result = await responseJSON(
      await (window.MiBolsilloApi?.fetch || fetch)('/api/auth/email-code', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: field('email').value.trim(), purpose }),
      }),
    );
    resendAt = Date.now() + 60000;
    updateResend();
    return result;
  }

  function showLogin(text) {
    activeUser = null;
    setMode('login');
    field('title').textContent = 'Iniciar sesión';
    field('name-label').hidden = field('confirm-label').hidden = true;
    field('name').required = field('confirm').required = false;
    field('password').minLength = 1;
    field('password').autocomplete = 'current-password';
    toggle.textContent = 'Crear cuenta';
    window.MiBolsilloEntry?.close();
    const status = document.getElementById('entry-status');
    if (status) status.hidden = true;
    host.hidden = false;
    field('password').value = field('confirm').value = '';
    pending(false);
    message(text);
  }
  function openAccount(session) {
    if (reauthentication) {
      field('password').value = field('confirm').value = '';
      // El padre verifica la cuenta directamente con el servidor; no se envían tokens.
      window.parent.postMessage({ type: 'mibolsillo:reauthenticated' }, location.origin);
      return;
    }
    activeUser = session.user || null;
    field('password').value = field('confirm').value = '';
    host.hidden = true;
    message('');
    window.MiBolsilloEntry?.open(session);
  }
  async function responseJSON(response) {
    let body;
    try {
      body = await response.json();
    } catch {
      throw new Error(
        'El servicio de cuentas no está disponible. Comprueba la conexión e inténtalo de nuevo.',
      );
    }
    if (!response.ok) {
      throw new Error(body.error || body.message || 'No se pudo completar la operación.');
    }
    return body;
  }
  async function refreshSession() {
    if (busy) return;
    pending(true);
    retry.hidden = true;
    try {
      const options = await responseJSON(
        await (window.MiBolsilloApi?.fetch || fetch)('/api/auth/options'),
      );
      emailVerification = options.emailVerification === true;
      const response = await (window.MiBolsilloApi?.fetch || fetch)('/api/auth/session', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (response.status === 401) {
        showLogin();
        return;
      }
      const session = await responseJSON(response);
      if (session.legacyMode === true || session.user?.id) openAccount(session);
      else throw new Error('El servicio no devolvió una sesión válida.');
    } catch (error) {
      showLogin(error.message || 'No se pudo conectar con el servidor.');
      retry.hidden = false;
    } finally {
      pending(false);
    }
  }
  toggle.addEventListener('click', () => {
    setMode(mode === 'login' ? 'register' : 'login');
    field('password').value = field('confirm').value = '';
  });
  field('forgot').addEventListener('click', () => {
    setMode('forgot');
    field('password').value = field('confirm').value = '';
    field('email').focus();
  });
  field('show').addEventListener('change', () => {
    field('password').type = field('confirm').type = field('show').checked ? 'text' : 'password';
  });
  field('change-email').addEventListener('click', () => {
    setMode(mode === 'reset' ? 'forgot' : 'register');
    field('password').value = field('confirm').value = '';
    field('email').focus();
  });
  setInterval(updateResend, 1000);
  field('resend').addEventListener('click', async () => {
    if (busy || Date.now() < resendAt) return;
    pending(true);
    try {
      await sendCode(mode === 'reset' ? 'reset' : 'register');
      field('code').value = '';
      field('code-note').textContent =
        'Nuevo código enviado. Revisa tu correo; los códigos anteriores ya no sirven.';
      message('');
    } catch (error) {
      message(error.message || 'No se pudo enviar el código.');
    } finally {
      pending(false);
    }
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy || !form.reportValidity()) return;
    if (
      ['register', 'verify-register', 'reset'].includes(mode) &&
      field('password').value !== field('confirm').value
    ) {
      message('Las contraseñas no coinciden.');
      field('confirm').setAttribute('aria-invalid', 'true');
      field('confirm').focus();
      return;
    }
    const values = { email: field('email').value.trim(), password: field('password').value };
    if (['register', 'verify-register'].includes(mode)) values.nombre = field('name').value.trim();
    if (mode === 'verify-register') values.code = field('code').value.trim();
    pending(true);
    message('');
    try {
      if ((mode === 'register' && emailVerification) || mode === 'forgot') {
        const registration = mode === 'register';
        await sendCode(registration ? 'register' : 'reset');
        setMode(registration ? 'verify-register' : 'reset');
        field('code').focus();
        return;
      }
      if (mode === 'reset') {
        await responseJSON(
          await (window.MiBolsilloApi?.fetch || fetch)('/api/auth/reset-password', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: values.email,
              code: field('code').value.trim(),
              newPassword: values.password,
            }),
          }),
        );
        showLogin();
        field('success').textContent =
          'Contraseña actualizada. Inicia sesión con tu nueva contraseña.';
        field('success').hidden = false;
        field('password').focus();
        return;
      }
      const session = await responseJSON(
        await (window.MiBolsilloApi?.fetch || fetch)(
          '/api/auth/' + (mode === 'verify-register' ? 'register' : mode),
          {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(values),
          },
        ),
      );
      if (!session.user?.id) throw new Error('No se pudo confirmar la sesión.');
      if (!reauthentication) {
        try {
          channel?.postMessage({ type: 'signed-in', userId: session.user.id });
        } catch {
          message('La sesión se confirmó. Las otras pestañas se verificarán al volver a ellas.');
        }
      }
      openAccount(session);
    } catch (error) {
      message(error.message || 'No se pudo acceder a la cuenta.');
    } finally {
      pending(false);
    }
  });
  retry.addEventListener('click', refreshSession);
  form.addEventListener('input', (event) => {
    event.target.removeAttribute('aria-invalid');
    message('');
    field('success').hidden = true;
  });
  channel?.addEventListener('message', (event) => {
    if (
      event.data?.type === 'signed-out' ||
      (event.data?.type === 'signed-in' && activeUser && event.data.userId !== activeUser.id)
    ) {
      showLogin('La sesión cambió. Inicia sesión para continuar.');
    }
  });
  window.MiBolsilloAccountAccess = Object.freeze({ showLogin, refreshSession });
  refreshSession();
})();
