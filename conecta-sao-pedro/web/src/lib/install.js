// "Instalar aplicativo": guarda o convite do navegador (Android/desktop) para oferecer no momento certo.
import { useEffect, useState } from 'react';

let deferred = null;
const listeners = new Set();

function emit(){
    listeners.forEach((listener) => listener());
}

window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event;
    emit();
});

window.addEventListener('appinstalled', () => {
    deferred = null;
    emit();
});

export function useInstall(){
    const [, setTick] = useState(0);
    useEffect(() => {
        const listener = () => setTick((value) => value + 1);
        listeners.add(listener);
        return () => listeners.delete(listener);
    }, []);

    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    const ios = /iphone|ipad|ipod/i.test(window.navigator.userAgent);

    async function install(){
        if(!deferred){
            return false;
        }
        deferred.prompt();
        const choice = await deferred.userChoice;
        deferred = null;
        emit();
        return choice.outcome === 'accepted';
    }

    return { canPrompt: Boolean(deferred), standalone, ios, install };
}
