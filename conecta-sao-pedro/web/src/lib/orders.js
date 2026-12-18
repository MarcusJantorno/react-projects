// Textos e cores das situações de um pedido, usados pelo cliente e pela loja.
export const ORDER_STATUS = {
    new: { label: 'Aguardando a loja', store: 'Novo', tone: 'warn' },
    accepted: { label: 'Em preparo', store: 'Em preparo', tone: 'accent' },
    ready: { label: 'Pronto para retirada', store: 'Pronto para retirada', tone: 'ok' },
    delivering: { label: 'Saiu para entrega', store: 'Saiu para entrega', tone: 'ok' },
    done: { label: 'Concluído', store: 'Concluído', tone: 'muted' },
    cancelled: { label: 'Cancelado', store: 'Cancelado', tone: 'danger' }
};

export const PAYMENT_METHODS = {
    pix: 'Pix',
    cash: 'Dinheiro',
    card: 'Cartão na entrega ou retirada'
};

export const FULFILLMENT = {
    pickup: 'Retirar na loja',
    delivery: 'Entrega'
};
