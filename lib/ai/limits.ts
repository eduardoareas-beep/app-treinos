// Limites compartilhados entre o navegador e o servidor (sem importar o SDK).
export const DAILY_LIMIT = 30; // gerações + importações por personal em 24 h
export const SWAP_DAILY_LIMIT = 15; // trocas de exercício com IA por aluno em 24 h
export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
export const MAX_IMPORT_FILES = 10;
export const IMPORT_ACCEPT = ".jpg,.jpeg,.png,.webp,.pdf,.xlsx,.csv";
