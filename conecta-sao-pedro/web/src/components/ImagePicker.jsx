import { useState } from 'react';
import { Camera, X } from '@phosphor-icons/react';
import { uploadImage } from '../lib/api';
import { useApp } from '../lib/app';

// Escolhe fotos da galeria ou da câmera, envia e devolve os endereços. "value" é sempre uma lista.
export function ImagePicker({ value, onChange, max = 1, label = 'Adicionar foto', shape = 'square' }){
    const { toast } = useApp();
    const [busy, setBusy] = useState(false);

    async function onFiles(event){
        const files = Array.from(event.target.files || []).slice(0, max - value.length);
        event.target.value = '';
        if(!files.length){
            return;
        }
        setBusy(true);
        const urls = [];
        try{
            for(const file of files){
                urls.push(await uploadImage(file));
            }
        }catch(error){
            toast(error.message, 'error');
        }
        setBusy(false);
        if(urls.length){
            onChange([...value, ...urls]);
        }
    }

    return (
        <div className={`picker picker--${shape}`}>
            {value.map((url) => (
                <div className="picker__item" key={url}>
                    <img src={url} alt="Foto escolhida" />
                    <button type="button" className="picker__remove" aria-label="Remover foto" onClick={() => onChange(value.filter((item) => item !== url))}>
                        <X size={14} weight="bold" />
                    </button>
                </div>
            ))}
            {value.length < max && (
                <label className={`picker__add${busy ? ' is-busy' : ''}`}>
                    {busy ? <span className="spinner" /> : <Camera size={24} aria-hidden="true" />}
                    <span>{busy ? 'Enviando...' : label}</span>
                    <input type="file" accept="image/*" multiple={max > 1} disabled={busy} onChange={onFiles} className="sr-only" />
                </label>
            )}
        </div>
    );
}
