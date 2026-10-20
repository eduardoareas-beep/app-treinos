// Pede ao servidor para enviar por push as notificações recém-criadas pelos
// gatilhos do banco (mensagem, treino concluído, ficha nova). Fire-and-forget.
export function dispatchPush() {
  fetch("/api/push/dispatch", { method: "POST" }).catch(() => {});
}
