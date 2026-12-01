import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export class ArquivoXmlDto {
  @IsOptional() @IsString() @MaxLength(200) nome?: string;
  @IsString() @MaxLength(3_000_000) xml: string;
}

export class ImportarXmlDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => ArquivoXmlDto) arquivos: ArquivoXmlDto[];
}

export class NovoProdutoCompraDto {
  @IsString() @MaxLength(255) nome: string;
  @IsOptional() @IsString() @MaxLength(60) codigoInterno?: string;
  @IsOptional() @IsString() @MaxLength(80) categoria?: string;
  @IsOptional() @IsString() @MaxLength(20) unidade?: string;
}

export class ItemCompraDto {
  @IsInt() @Min(1) indice: number;
  @IsIn(['vincular', 'criar', 'ignorar']) acao: 'vincular' | 'criar' | 'ignorar';
  @IsOptional() @IsUUID() produtoId?: string;
  @IsOptional() @ValidateNested() @Type(() => NovoProdutoCompraDto) novo?: NovoProdutoCompraDto;
  /** Unidades de estoque por unidade da nota (caixa com 12 → 12). Padrão 1. */
  @IsOptional() @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) @Max(1_000_000) fator?: number;
  /** Custo por unidade de estoque; se omitido, vem da nota (com frete/despesas rateados). */
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(9_999_999_999) custoUnitario?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(9_999_999_999) precoVenda?: number;
  @IsOptional() @IsBoolean() lembrarVinculo?: boolean;
}

export class ParcelaCompraDto {
  @IsDateString() vencimento: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(999_999_999.99) valor: number;
}

export class PagamentoCompraDto {
  @IsIn(['nenhum', 'avista', 'prazo']) forma: 'nenhum' | 'avista' | 'prazo';
  @IsOptional() @IsArray() @ArrayMaxSize(60) @ValidateNested({ each: true }) @Type(() => ParcelaCompraDto) parcelas?: ParcelaCompraDto[];
  /** Conta de onde saiu o dinheiro (pagamento à vista). */
  @IsOptional() @IsUUID() contaId?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(999_999_999.99) valorAvista?: number;
}

export class GerarCompraDto {
  @IsOptional() @IsUUID() fornecedorId?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => ItemCompraDto) itens: ItemCompraDto[];
  @ValidateNested() @Type(() => PagamentoCompraDto) pagamento: PagamentoCompraDto;
}

export class ManifestarDto {
  @IsIn(['ciencia', 'confirmada', 'desconhecida', 'nao_realizada']) tipo: 'ciencia' | 'confirmada' | 'desconhecida' | 'nao_realizada';
  @IsOptional() @IsString() @MaxLength(255) justificativa?: string;
}
