'use client'

export type EnderecoOpcao = { id: string; rotulo: string; endereco: string }

/** Escolha do endereço do cliente (principal + extras). Vazio = endereço principal. Some quando o cliente só tem um endereço. */
export function SeletorEndereco({ principal, extras, value, onChange, name = 'enderecoId' }: {
  principal: string; extras: EnderecoOpcao[]; value: string; onChange: (v: string) => void; name?: string
}) {
  if (!extras?.length) return null
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">Endereço</label>
      <select name={name} value={value} onChange={(e) => onChange(e.target.value)} className="w-full px-4 py-2.5 border border-border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/40">
        <option value="">Principal — {principal}</option>
        {extras.map((e) => <option key={e.id} value={e.id}>{e.rotulo} — {e.endereco}</option>)}
      </select>
    </div>
  )
}
