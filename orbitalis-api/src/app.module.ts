import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { RateLimitGuard } from './common/guards/rate-limit.guard';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter';
import { TenantInterceptor } from './common/interceptors/tenant.interceptor';
import { AuditoriaInterceptor } from './common/interceptors/auditoria.interceptor';
import { AuditoriaModule } from './modules/auditoria/auditoria.module';
import { PrismaModule } from './prisma/prisma.module';
import { HealthController } from './health.controller';
import { AuthModule } from './modules/auth/auth.module';
import { ClientesModule } from './modules/clientes/clientes.module';
import { AmbientesModule } from './modules/ambientes/ambientes.module';
import { EquipamentosModule } from './modules/equipamentos/equipamentos.module';
import { PushModule } from './modules/push/push.module';
import { OrdensServicoModule } from './modules/ordens-servico/ordens-servico.module';
import { RelatoriosModule } from './modules/relatorios/relatorios.module';
import { PlanosManutencaoModule } from './modules/planos-manutencao/planos-manutencao.module';
import { UsuariosModule } from './modules/usuarios/usuarios.module';
import { ModelosChecklistModule } from './modules/modelos-checklist/modelos-checklist.module';
import { ConfiguracaoEmpresaModule } from './modules/configuracao-empresa/configuracao-empresa.module';
import { NotificacoesModule } from './modules/notificacoes/notificacoes.module';
import { ContratosModule } from './modules/contratos/contratos.module';
import { AlertasModule } from './modules/alertas/alertas.module';
import { PendenciasModule } from './modules/pendencias/pendencias.module';
import { AgendaModule } from './modules/agenda/agenda.module';
import { CapacidadeModule } from './modules/capacidade/capacidade.module';
import { FeriadosModule } from './modules/feriados/feriados.module';
import { TiposServicoModule } from './modules/tipos-servico/tipos-servico.module';
import { FornecedoresModule } from './modules/fornecedores/fornecedores.module';
import { DevolucoesModule } from './modules/devolucoes/devolucoes.module';
import { PedidosCompraModule } from './modules/pedidos-compra/pedidos-compra.module';
import { TransportadorasModule } from './modules/transportadoras/transportadoras.module';
import { FiliaisModule } from './modules/filiais/filiais.module';
import { LocacoesModule } from './modules/locacoes/locacoes.module';
import { ProdutosModule } from './modules/produtos/produtos.module';
import { InventariosModule } from './modules/inventarios/inventarios.module';
import { ServicosCatalogoModule } from './modules/servicos-catalogo/servicos-catalogo.module';
import { BuscaModule } from './modules/busca/busca.module';
import { OrcamentosModule } from './modules/orcamentos/orcamentos.module';
import { NotasCompraModule } from './modules/notas-compra/notas-compra.module';
import { NfeModule } from './modules/nfe/nfe.module';
import { VendasModule } from './modules/vendas/vendas.module';
import { FinanceiroModule } from './modules/financeiro/financeiro.module';
import { NfseModule } from './modules/nfse/nfse.module';
import { CobrancaModule } from './modules/cobranca/cobranca.module';
import { ArmazenamentoModule } from './modules/armazenamento/armazenamento.module';
import { ConvitesModule } from './modules/convites/convites.module';
import { PerfilModule } from './modules/perfil/perfil.module';
import { EquipeModule } from './modules/equipe/equipe.module';
import { OnboardingModule } from './modules/onboarding/onboarding.module';

@Module({
  controllers: [HealthController],
  providers: [
    { provide: APP_FILTER, useClass: PrismaExceptionFilter },
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_INTERCEPTOR, useClass: TenantInterceptor },
    { provide: APP_INTERCEPTOR, useClass: AuditoriaInterceptor },
  ],
  imports: [
    PrismaModule,
    AuthModule,
    ClientesModule,
    AmbientesModule,
    EquipamentosModule,
    OrdensServicoModule,
    PushModule,
    RelatoriosModule,
    PlanosManutencaoModule,
    UsuariosModule,
    ModelosChecklistModule,
    ConfiguracaoEmpresaModule,
    NotificacoesModule,
    ContratosModule,
    AlertasModule,
    PendenciasModule,
    AgendaModule,
    CapacidadeModule,
    FeriadosModule,
    TiposServicoModule,
    FornecedoresModule,
    DevolucoesModule,
    PedidosCompraModule,
    TransportadorasModule,
    FiliaisModule,
    LocacoesModule,
    ProdutosModule,
    InventariosModule,
    ServicosCatalogoModule,
    BuscaModule,
    OrcamentosModule,
    VendasModule,
    NotasCompraModule,
    NfeModule,
    FinanceiroModule,
    NfseModule,
    CobrancaModule,
    ArmazenamentoModule,
    ConvitesModule,
    PerfilModule,
    EquipeModule,
    OnboardingModule,
    AuditoriaModule,
  ],
})
export class AppModule {}
