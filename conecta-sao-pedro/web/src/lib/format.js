// Formatação de dinheiro, datas, telefones e horários no padrão brasileiro.
const TIME_ZONE = 'America/Sao_Paulo';

export const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export function money(cents){
    return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// "24,90" | "24.90" | "R$ 1.234,50" -> centavos (ou null se não for um valor)
export function parseMoney(value){
    const clean = String(value || '').replace(/[^\d,.]/g, '');
    if(!clean){
        return null;
    }
    const normalized = clean.includes(',') ? clean.replace(/\./g, '').replace(',', '.') : clean;
    const number = Number(normalized);
    if(!Number.isFinite(number) || number <= 0){
        return null;
    }
    return Math.round(number * 100);
}

export function discount(price, oldPrice){
    if(!oldPrice || oldPrice <= price){
        return null;
    }
    return Math.round((1 - price / oldPrice) * 100);
}

export function timeAgo(iso){
    const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if(seconds < 60){
        return 'agora';
    }
    if(seconds < 3600){
        return `há ${Math.floor(seconds / 60)} min`;
    }
    if(seconds < 86400){
        return `há ${Math.floor(seconds / 3600)} h`;
    }
    if(seconds < 172800){
        return 'ontem';
    }
    if(seconds < 604800){
        return `há ${Math.floor(seconds / 86400)} dias`;
    }
    return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', timeZone: TIME_ZONE });
}

export function dateBR(value){
    // Datas puras (AAAA-MM-DD) não devem escorregar de dia por causa do fuso.
    const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00-03:00`) : new Date(value);
    return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: TIME_ZONE });
}

export function dateTimeBR(iso){
    return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: TIME_ZONE });
}

export function phoneMask(digits){
    const clean = String(digits || '').replace(/\D/g, '');
    if(clean.length === 11){
        return `(${clean.slice(0, 2)}) ${clean.slice(2, 7)}-${clean.slice(7)}`;
    }
    if(clean.length === 10){
        return `(${clean.slice(0, 2)}) ${clean.slice(2, 6)}-${clean.slice(6)}`;
    }
    return clean;
}

export function whatsappLink(digits, message = ''){
    const query = message ? `?text=${encodeURIComponent(message)}` : '';
    return `https://wa.me/55${digits}${query}`;
}

export function routeLink(lat, lng){
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

// Diz se o comércio está aberto agora (no horário de Brasília) e quando abre ou fecha.
export function openStatus(hours){
    if(!hours){
        return null;
    }
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
    const get = (type) => parts.find((part) => part.type === type).value;
    const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
    const now = `${get('hour') === '24' ? '00' : get('hour')}:${get('minute')}`;
    const today = hours[day];
    if(today && now >= today.open && now < today.close){
        return { open: true, label: `Aberto agora · fecha às ${today.close}` };
    }
    if(today && now < today.open){
        return { open: false, label: `Fechado · abre hoje às ${today.open}` };
    }
    for(let step = 1; step <= 7; step++){
        const next = hours[(day + step) % 7];
        if(next){
            const when = step === 1 ? 'amanhã' : WEEKDAYS[(day + step) % 7].toLowerCase();
            return { open: false, label: `Fechado · abre ${when} às ${next.open}` };
        }
    }
    return { open: false, label: 'Fechado' };
}

export function initials(name){
    return String(name || '?').trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
}

export function plural(count, one, many){
    return `${count} ${count === 1 ? one : many}`;
}
