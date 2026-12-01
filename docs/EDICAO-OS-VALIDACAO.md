# Edição de OS e pagamentos — validação de 30/11/2026

## Comportamento

- O número da OS e a linha em “OS Recentes” abrem o atendimento, inclusive se concluído. O nome do cliente abre seu perfil.
- “Editar OS e status” permite alterar cliente vinculado, veículo, placa, etapa, mecânico, comissão, data, horário, observações, serviços, peças, anexo e total.
- O total original de OS antigas sem preços discriminados é mantido. Trocar etapa não zera pagamentos. A remoção de anexo só ocorre ao salvar.
- “Editar pagamentos” corrige valor, data, forma e situação de um lançamento existente. O valor pago e o saldo da mesma OS são recalculados, sem criar outra receita ou mudar sua etapa.
- A troca de cliente também corrige o vínculo dos recebimentos daquela OS. Lançamentos de outras OS ficam intactos.
- Indicadores de recebimentos, gráficos financeiros e total pago do cliente consideram somente lançamentos pagos. Datas sem horário mantêm o mês informado, inclusive no primeiro dia do mês.

## Verificação realizada

- 30 testes automatizados: fluxo de OS, contrato de dados, modo demonstração e 12 cenários de edição, incluindo conflitos e compensação após falhas de gravação.
- Navegador interno com dados fictícios: abertura pelo dashboard, perfil do cliente, edição de OS concluída, total legado, horário, centavos com vírgula, lista/formulário de pagamentos e erro de gravação visível.
- Desktop e viewport 390 × 844: formulário em uma coluna, rolagem interna, botões acessíveis e sem rolagem horizontal. Modal cobre o botão flutuante do assistente.
- Typecheck, build, validação do bundle e sincronização de fontes/template.

## Limites e dados reais

Nenhuma migração nem gravação foi executada no Supabase real. A consulta ao schema foi somente leitura. O preview recusa gravações; a persistência bem-sucedida foi verificada com banco simulado nos testes.

As atualizações usam filtros de concorrência, verificam as linhas retornadas e tentam compensar gravações confirmadas se uma etapa posterior falhar. São requisições separadas, não uma transação SQL atômica. Falha de rede ou de compensação exige reabrir e conferir a OS; a interface avisa quando a correção não foi concluída.

Comissões já pagas não são alteradas automaticamente. Divergências antigas entre valor pago da OS e receitas vinculadas são apresentadas na edição; não há reparo em massa. Ao corrigir um pagamento, apenas aquela OS é recalculada.

Esta validação se refere à proposta no PR, não comprova publicação no domínio oficial.
