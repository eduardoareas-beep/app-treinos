// Pede ao servidor para enviar por push as notificações recém-criadas pelos
// gatilhos do banco (mensagem, treino concluído, ficha nova). Fire-and-forget.
// Chame depois de toda escrita que dispara um desses gatilhos: o banco não tem
// como chamar o app sozinho. Notificações criadas no servidor usam notify().
export function dispatchPush() {
  fetch("/api/push/dispatch", { method: "POST" }).catch(() => {});
}
