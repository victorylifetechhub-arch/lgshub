import { useState, useEffect, useCallback } from 'react';

const INSTALLED_STORAGE_KEY = 'crowglo_pwa_installed';

function checkStandaloneMode() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true ||
    window.localStorage.getItem(INSTALLED_STORAGE_KEY) === 'true'
  );
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState(() =>
    typeof window !== 'undefined' ? window.__deferredPwaPrompt || null : null
  );
  const [isInstalled, setIsInstalled] = useState(() => checkStandaloneMode());
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [swReady, setSwReady] = useState(false);
  const [installStatusMsg, setInstallStatusMsg] = useState('');

  useEffect(() => {
    const syncInstalledState = () => {
      const standalone = checkStandaloneMode();
      setIsInstalled(standalone);
      if (standalone) {
        setShowInstallGuide(false);
      }
    };

    syncInstalledState();

    if (window.__deferredPwaPrompt) {
      setDeferredPrompt(window.__deferredPwaPrompt);
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then(() => setSwReady(true))
        .catch(() => setSwReady(false));
    }

    const handleBeforeInstall = (e) => {
      e.preventDefault();
      window.__deferredPwaPrompt = e;
      setDeferredPrompt(e);
      setInstallStatusMsg('');
    };

    const handleAppInstalled = () => {
      window.localStorage.setItem(INSTALLED_STORAGE_KEY, 'true');
      window.__deferredPwaPrompt = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
      setShowInstallGuide(false);
      setInstallStatusMsg('');
    };

    const displayModeQuery = window.matchMedia('(display-mode: standalone)');
    displayModeQuery.addEventListener('change', syncInstalledState);
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      displayModeQuery.removeEventListener('change', syncInstalledState);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const triggerInstall = useCallback(async () => {
    setInstallStatusMsg('');
    const promptEvent = deferredPrompt || window.__deferredPwaPrompt;

    if (promptEvent) {
      try {
        await promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;
        window.__deferredPwaPrompt = null;
        setDeferredPrompt(null);

        if (outcome === 'accepted') {
          window.localStorage.setItem(INSTALLED_STORAGE_KEY, 'true');
          setIsInstalled(true);
          setShowInstallGuide(false);
        } else {
          setInstallStatusMsg('Installation was cancelled.');
          setShowInstallGuide(true);
        }
      } catch {
        setShowInstallGuide(true);
      }
      return;
    }

    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration('/');
        setSwReady(Boolean(reg?.active || reg?.installing || reg?.waiting));
      } catch {
        setSwReady(false);
      }
    }

    setShowInstallGuide(true);
  }, [deferredPrompt]);

  return {
    canPromptNative: Boolean(deferredPrompt || (typeof window !== 'undefined' && window.__deferredPwaPrompt)),
    isInstalled,
    swReady,
    installStatusMsg,
    showInstallGuide,
    setShowInstallGuide,
    triggerInstall,
  };
}
