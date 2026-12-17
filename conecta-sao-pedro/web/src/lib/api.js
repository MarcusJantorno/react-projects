// Conversa com a API: guarda o token do login e transforma erros em mensagens prontas para a tela.
const TOKEN_KEY = 'csp_token';

export function getToken(){
    return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token){
    if(token){
        localStorage.setItem(TOKEN_KEY, token);
    }else{
        localStorage.removeItem(TOKEN_KEY);
    }
}

export class ApiError extends Error {
    constructor(message, status, code){
        super(message);
        this.status = status;
        this.code = code || null;
    }
}

async function request(path, options){
    let response;
    try{
        response = await fetch(`/api${path}`, options);
    }catch(error){
        if(error.name === 'AbortError'){
            throw error;
        }
        throw new ApiError('Sem conexão. Confira sua internet e tente de novo.', 0);
    }
    const data = await response.json().catch(() => ({}));
    if(!response.ok){
        if(response.status === 401 && data.code === 'LOGIN' && getToken()){
            // O login venceu: limpa e avisa o aplicativo para pedir a entrada de novo.
            setToken(null);
            window.dispatchEvent(new Event('csp:logout'));
        }
        throw new ApiError(data.error || 'Algo deu errado. Tente de novo.', response.status, data.code);
    }
    return data;
}

export function api(path, { method = 'GET', body, signal } = {}){
    const headers = {};
    const token = getToken();
    if(token){
        headers.Authorization = `Bearer ${token}`;
    }
    if(body !== undefined){
        headers['Content-Type'] = 'application/json';
    }
    return request(path, { method, headers, signal, body: body !== undefined ? JSON.stringify(body) : undefined });
}

// Reduz a foto no próprio celular antes de enviar: economiza o pacote de dados de quem publica e de quem vê.
async function shrink(file, maxSide = 1280){
    try{
        const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.84));
        return blob || file;
    }catch{
        return file;
    }
}

export async function uploadImage(file){
    if(!file.type.startsWith('image/')){
        throw new ApiError('Escolha um arquivo de imagem.', 400);
    }
    const form = new FormData();
    form.append('file', await shrink(file), 'foto.jpg');
    const data = await request('/uploads', {
        method: 'POST',
        headers: { Authorization: `Bearer ${getToken()}` },
        body: form
    });
    return data.url;
}

// Baixa um arquivo protegido por login (as planilhas da administração).
export async function download(path, fallbackName){
    const response = await fetch(`/api${path}`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if(!response.ok){
        const data = await response.json().catch(() => ({}));
        throw new ApiError(data.error || 'Não foi possível baixar o arquivo.', response.status);
    }
    const disposition = response.headers.get('Content-Disposition') || '';
    const match = disposition.match(/filename="([^"]+)"/);
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = match ? match[1] : fallbackName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
}
