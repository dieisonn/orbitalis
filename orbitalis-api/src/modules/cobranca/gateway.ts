/** Porta de saída para o gateway de pagamento (hoje Asaas). Trocar de gateway = escrever outro adaptador. */

export interface ClienteGateway { id: string }
export interface AssinaturaGateway { id: string }
export interface CobrancaGateway { id: string; valor: number; vencimento: string; status: string; urlFatura: string | null }

export interface PagamentoGateway {
  configurado(): boolean;
  criarCliente(d: { nome: string; cpfCnpj: string; email: string; empresaId: string }): Promise<ClienteGateway>;
  criarAssinatura(d: { clienteId: string; valor: number; primeiroVencimento: string; descricao: string; empresaId: string }): Promise<AssinaturaGateway>;
  cobrancasDaAssinatura(assinaturaId: string): Promise<CobrancaGateway[]>;
  cancelarAssinatura(assinaturaId: string): Promise<void>;
}

export const PAGAMENTO_GATEWAY = Symbol('PAGAMENTO_GATEWAY');

export class AsaasGateway implements PagamentoGateway {
  private get base() { return (process.env.ASAAS_API_URL || 'https://api.asaas.com/v3').replace(/\/$/, ''); }
  private get chave() { return process.env.ASAAS_API_KEY || ''; }

  configurado() { return !!this.chave; }

  private async chamar<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15_000);
    try {
      const res = await fetch(`${this.base}${caminho}`, {
        method: metodo,
        headers: { 'Content-Type': 'application/json', access_token: this.chave, 'User-Agent': 'Orbitalis' },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        signal: ctrl.signal,
      });
      const json = (await res.json().catch(() => ({}))) as any;
      if (!res.ok) throw new Error(json?.errors?.[0]?.description || `Gateway respondeu ${res.status}`);
      return json as T;
    } finally {
      clearTimeout(t);
    }
  }

  async criarCliente(d: { nome: string; cpfCnpj: string; email: string; empresaId: string }) {
    const r = await this.chamar<{ id: string }>('POST', '/customers', {
      name: d.nome, cpfCnpj: d.cpfCnpj, email: d.email, externalReference: d.empresaId, notificationDisabled: false,
    });
    return { id: r.id };
  }

  async criarAssinatura(d: { clienteId: string; valor: number; primeiroVencimento: string; descricao: string; empresaId: string }) {
    const r = await this.chamar<{ id: string }>('POST', '/subscriptions', {
      customer: d.clienteId, billingType: 'UNDEFINED', value: d.valor, nextDueDate: d.primeiroVencimento,
      cycle: 'MONTHLY', description: d.descricao, externalReference: d.empresaId,
    });
    return { id: r.id };
  }

  async cobrancasDaAssinatura(assinaturaId: string) {
    const r = await this.chamar<{ data: any[] }>('GET', `/subscriptions/${encodeURIComponent(assinaturaId)}/payments?limit=20`);
    return (r.data ?? []).map((p) => ({ id: p.id, valor: Number(p.value), vencimento: p.dueDate, status: p.status, urlFatura: p.invoiceUrl ?? null }));
  }

  async cancelarAssinatura(assinaturaId: string) {
    await this.chamar('DELETE', `/subscriptions/${encodeURIComponent(assinaturaId)}`);
  }
}
