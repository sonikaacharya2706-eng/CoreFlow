export const isValidGoogleClientId = (id) =>
  typeof id === 'string' && id.trim().endsWith('.apps.googleusercontent.com');

export const loadGoogleIdentity = (timeoutMs = 10000) =>
  new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) {
      resolve(window.google.accounts.id);
      return;
    }

    let settled = false;
    let timeoutId;
    const script =
      document.querySelector('script[src="https://accounts.google.com/gsi/client"]') ||
      document.createElement('script');

    if (!script.src) {
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    const cleanup = () => {
      script.removeEventListener('load', handleLoad);
      script.removeEventListener('error', handleError);
      window.clearTimeout(timeoutId);
    };

    const settle = (callback, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback(value);
    };

    const handleLoad = () => {
      if (window.google?.accounts?.id) {
        settle(resolve, window.google.accounts.id);
      } else {
        settle(reject, new Error('Google Identity Services did not initialize.'));
      }
    };

    const handleError = () => {
      settle(reject, new Error('Google Identity Services could not be loaded.'));
    };

    script.addEventListener('load', handleLoad);
    script.addEventListener('error', handleError);

    timeoutId = window.setTimeout(() => {
      settle(reject, new Error('Google Identity Services is taking too long to load.'));
    }, timeoutMs);
  });
