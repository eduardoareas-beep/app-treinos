# Migração do banco e das funções para São Paulo

Feita em 20/12/2026: Supabase de `us-west-2` para `sa-east-1` e funções da Vercel de `pdx1` para `gru1`.
Este documento serve de roteiro para uma próxima troca de projeto ou de região.

## Critério e resultado

Seguir só se o total p50 caísse ao menos 150 ms em `/treino` e em `/treino/[dayId]`.

| Total p50 em produção, 20 requisições sequenciais por rota, a partir do Brasil | Antes | Depois |
|---|---|---|
| `/treino` | 453 ms | 231 ms |
| `/treino/[dayId]` | 504 ms | 196 ms |

A medição não cobre o app sob carga (para isso, ver `load/treino.k6.js`).

Rodado em produção após a troca: k6, 10 VUs simultâneos, 30 s, sem pausa entre as duas rotas.

| Rota | mediana | p95 | p99 |
|---|---|---|---|
| `/treino` | 228 ms | 368 ms | 567 ms |
| `/treino/[dayId]` | 222 ms | 365 ms | 489 ms |

600 iterações, 0% de erro, dentro do limite de 1800 ms definido no script. Sem medição sob carga de antes da troca para comparar, mas o ganho da medição sequencial se sustenta com carga simultânea.

## Riscos a tratar em qualquer troca

- **URLs assinadas gravadas no banco** apontam para o projeto antigo. É preciso gerar novas; trocar só o host não funciona.
- **Sessões:** o projeto novo tem chaves próprias, então todos entram de novo.
- **Escritas durante a troca** se perdem, inclusive cron e webhooks. Usar o modo de manutenção.
- **Fila offline:** pedir que os alunos sincronizem antes e não saiam da conta durante a janela (sair apaga a fila).
- **Storage:** o dump leva só os metadados; os arquivos se copiam à parte.

## O que o dump pelo CLI não copiou

`supabase db dump` seguido de restore terminou sem erro, mas o resultado não era equivalente. Faltaram:

- gatilhos em tabelas do schema `auth`;
- políticas de `storage.objects`;
- os `revoke` em funções e tabelas.

Comparar políticas, gatilhos, funções e permissões dos dois projetos antes de usar o novo.

## Roteiro

1. Criar o projeto novo, restaurar esquema e dados e corrigir o que o dump não copiou.
2. Refazer a configuração de Auth e rodar os advisors.
3. Validar num preview, com as variáveis apontando para o projeto novo, e aplicar o critério.
4. Publicar o modo de manutenção alguns dias antes da troca.
5. Na janela, fora do horário do cron: `MAINTENANCE_MODE=1` com novo deploy e `supabase/maintenance/freeze.sql` no projeto antigo.
6. Recarregar **só os dados** no projeto novo, numa única transação (`supabase db dump --data-only`, apagar e carregar com `session_replication_role = replica`). Isso preserva esquema, permissões, Auth e chaves já testados. Comparar o conteúdo tabela por tabela.
7. Trocar as variáveis do Supabase, mudar a região em `vercel.json`, desligar a manutenção e testar.

O dump contém dados pessoais e hashes de senha: fica fora do repositório e é apagado ao final.

## Rollback

Rodar `supabase/maintenance/unfreeze.sql` no projeto antigo, voltar as variáveis e a região e fazer novo deploy.
Depois que o app reabre, o que for gravado no projeto novo se perde no rollback, salvo cópia manual.

## Referências

- [Backup e restauração via CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
- [Região das funções na Vercel](https://vercel.com/docs/functions/configuring-functions/region)
