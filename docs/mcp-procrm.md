# Servidor MCP do ProCRM

O ProCRM expõe um servidor MCP (Streamable HTTP) em `/api/mcp`. Com ele, o Claude
consulta e altera o CRM: contatos, conversas, Kanban (pipelines, etapas e negócios),
automações, flows, transmissões, respostas rápidas, formulários e relatórios.

## 1. Criar uma chave com os escopos necessários

Em **Configurações → Chaves de API → Nova chave**, marque só os escopos que quer
liberar. O Claude só vê as ferramentas dos escopos marcados. A chave aparece uma vez.

| Área | Leitura | Escrita | Exclusão |
| --- | --- | --- | --- |
| Contatos | `contacts:read` | `contacts:write` | `contacts:delete` |
| Tags | `tags:manage` | `tags:manage` | `tags:manage` |
| Conversas | `conversations:read` | `conversations:write` | `conversations:delete` |
| Mensagens | `messages:read` | `messages:send` | — |
| Kanban | `pipelines:read`, `deals:read` | `pipelines:write`, `deals:write` | `pipelines:delete`, `deals:delete` |
| Automações | `automations:read` | `automations:write` | `automations:delete` |
| Flows | `flows:read` | — | `flows:delete` |
| Transmissões | `broadcasts:read` | `broadcasts:send` | — |
| Respostas rápidas | `quick_replies:read` | `quick_replies:write` | `quick_replies:delete` |
| Formulários | `lead_forms:read` | — | — |
| Relatórios | `reports:read` | — | — |

Sem escopo nenhum, a chave só mostra `whoami`, que informa a conta e os escopos.

## 2. Conectar o Claude Code

```bash
claude mcp add --transport http procrm https://SEU-DOMINIO/api/mcp \
  --header "Authorization: Bearer wacrm_live_SUA_CHAVE"
```

Para um cliente genérico, a configuração é a mesma: URL `https://SEU-DOMINIO/api/mcp` e
o cabeçalho `Authorization: Bearer <chave>`.

> A URL precisa ser pública e HTTPS. Em `localhost` só funciona para clientes que rodam
> na mesma máquina.

## 3. Segurança

- Ferramentas de exclusão e de envio em massa pedem `confirm: true` e são marcadas como
  destrutivas, então o cliente costuma pedir confirmação antes.
- Envios reais (`send_message`, `send_broadcast`) usam as mesmas funções do app, com as
  mesmas regras de janela e de template da Meta.
- Toda consulta é filtrada pela conta da chave.
- Limite de requisições por chave (mesmo bucket da API pública).
- Use uma chave só com os escopos da tarefa e revogue a chave quando não precisar mais.

## 4. Ferramentas

**Contatos e tags:** `list_contacts`, `get_contact`, `create_contact`, `update_contact`,
`delete_contact`, `add_contact_note`, `list_tags`, `create_tag`, `delete_tag`.

**Conversas e mensagens:** `list_conversations`, `get_conversation`, `update_conversation`,
`mark_conversation_read`, `delete_conversation`, `list_messages`, `send_message`.

**Kanban:** `list_pipelines`, `create_pipeline`, `update_pipeline`, `delete_pipeline`,
`create_stage`, `update_stage`, `delete_stage`, `list_deals`, `get_deal`, `create_deal`,
`update_deal`, `move_deal`, `delete_deal`.

**Automações e flows:** `list_automations`, `get_automation`, `set_automation_active`,
`update_automation`, `delete_automation`, `list_flows`, `get_flow`, `delete_flow`.

**Transmissões, respostas rápidas e formulários:** `list_broadcasts`, `get_broadcast`,
`send_broadcast`, `list_quick_replies`, `create_quick_reply`, `update_quick_reply`,
`delete_quick_reply`, `list_lead_forms`.

**Relatórios:** `crm_overview`, `pipeline_report`, `conversations_report`.

## 5. Limitações conhecidas

- Criar e editar o desenho de automações e flows (passos e nós) ainda é feito pelo
  painel. Pelo MCP dá para listar, ver, ativar, editar nome e descrição e excluir.
- Ativar ou pausar um flow não está exposto: ele passa pelas validações do painel.
- Campos personalizados e configurações da conta (WhatsApp, IA, Meta Ads) não estão
  expostos.
