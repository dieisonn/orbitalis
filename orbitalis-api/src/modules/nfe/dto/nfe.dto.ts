import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

const vazioParaNull = ({ value }: { value: unknown }) => (value === '' ? null : value);

export class ConfigNfeDto {
  @IsOptional() @Transform(vazioParaNull) @Matches(/^\d{2,14}$/, { message: 'Inscrição estadual: só números (ou deixe em branco)' }) inscricaoEstadual?: string | null;
  @IsOptional() @Transform(vazioParaNull) @IsString() @MaxLength(120) endLogradouro?: string | null;
  @IsOptional() @Transform(vazioParaNull) @IsString() @MaxLength(20) endNumero?: string | null;
  @IsOptional() @Transform(vazioParaNull) @IsString() @MaxLength(60) endComplemento?: string | null;
  @IsOptional() @Transform(vazioParaNull) @IsString() @MaxLength(80) endBairro?: string | null;
  @IsOptional() @Transform(vazioParaNull) @Matches(/^\d{8}$/, { message: 'CEP: 8 dígitos' }) endCep?: string | null;
  @IsOptional() @Transform(vazioParaNull) @Matches(/^\d{10,14}$/, { message: 'Telefone: só números com DDD' }) endFone?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(889) serieNfe?: number;
  @IsOptional() @IsInt() @Min(1) @Max(889) serieNfce?: number;
  @IsOptional() @Transform(vazioParaNull) @Matches(/^\d{1,6}$/, { message: 'ID do CSC: até 6 dígitos' }) cscId?: string | null;
  /** Segredo do CSC; vazio mantém o atual */
  @IsOptional() @IsString() @MaxLength(60) cscToken?: string;
  @IsOptional() @Matches(/^[1-7]\d{3}$/, { message: 'CFOP: 4 dígitos' }) cfopPadrao?: string;
  @IsOptional() @IsIn(['101', '102', '103', '300', '400', '500', '00', '20', '40', '41', '50', '60']) tribIcmsPadrao?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) icmsAliquotaPadrao?: number;
  @IsOptional() @Matches(/^\d{2}$/) cstPisPadrao?: string;
  @IsOptional() @Matches(/^\d{2}$/) cstCofinsPadrao?: string;
  /** Último número já emitido (vindo de outro sistema), por modelo; só avança */
  @IsOptional() @IsInt() @Min(0) @Max(999_999_999) ultimoNumeroNfe?: number;
  @IsOptional() @IsInt() @Min(0) @Max(999_999_999) ultimoNumeroNfce?: number;
}

export class EnderecoDto {
  @IsString() @MaxLength(120) logradouro: string;
  @IsString() @MaxLength(20) numero: string;
  @IsOptional() @IsString() @MaxLength(60) complemento?: string;
  @IsString() @MaxLength(80) bairro: string;
  @Matches(/^\d{7}$/, { message: 'Código IBGE do município: 7 dígitos' }) ibge: string;
  @IsString() @MaxLength(80) cidade: string;
  @IsString() @Matches(/^[A-Za-z]{2}$/) uf: string;
  @Matches(/^\d{8}$/, { message: 'CEP: 8 dígitos' }) cep: string;
  @IsOptional() @IsString() @MaxLength(14) fone?: string;
}

export class DestinatarioDto {
  @IsOptional() @Matches(/^(\d{11}|\d{14})$/, { message: 'CPF/CNPJ: só números' }) doc?: string;
  @IsOptional() @IsString() @MaxLength(60) nome?: string;
  @IsOptional() @IsIn(['1', '2', '9']) indIE?: '1' | '2' | '9';
  @IsOptional() @IsString() @MaxLength(14) ie?: string;
  @IsOptional() @IsString() @MaxLength(60) email?: string;
  @IsOptional() @ValidateNested() @Type(() => EnderecoDto) endereco?: EnderecoDto;
}

export class ItemNotaDto {
  @IsString() @MaxLength(60) codigo: string;
  @IsOptional() @IsString() @MaxLength(14) ean?: string;
  @IsString() @MinLength(1) @MaxLength(120) descricao: string;
  @IsString() @MaxLength(8) ncm: string;
  @IsOptional() @IsString() @MaxLength(7) cest?: string;
  @IsString() @MaxLength(4) cfop: string;
  @IsString() @MaxLength(6) unidade: string;
  @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) @Max(99_999_999) quantidade: number;
  @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(9_999_999_999) valorUnitario: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) desconto?: number;
  @IsInt() @Min(0) @Max(8) origem: number;
  @IsOptional() @IsString() @MaxLength(3) csosn?: string;
  @IsOptional() @IsString() @MaxLength(2) cst?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) icmsAliquota?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) icmsReducaoBase?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) credSnAliquota?: number;
  @IsString() @MaxLength(2) cstPis: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(100) pisAliquota?: number;
  @IsString() @MaxLength(2) cstCofins: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(100) cofinsAliquota?: number;
}

export class PagamentoNotaDto {
  @IsIn(['01', '02', '03', '04', '05', '10', '11', '12', '13', '15', '16', '17', '18', '19', '90', '99']) tPag: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(999_999_999.99) valor: number;
  @IsOptional() @IsString() @MaxLength(60) descricao?: string;
}

export class EmitirNotaDto {
  @IsIn(['55', '65']) modelo: '55' | '65';
  @IsOptional() @IsUUID() vendaId?: string;
  @IsOptional() @IsUUID() clienteId?: string;
  @IsOptional() @IsString() @MaxLength(60) naturezaOperacao?: string;
  @IsOptional() @ValidateNested() @Type(() => DestinatarioDto) destinatario?: DestinatarioDto;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(990) @ValidateNested({ each: true }) @Type(() => ItemNotaDto) itens: ItemNotaDto[];
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => PagamentoNotaDto) pagamentos: PagamentoNotaDto[];
  @IsOptional() @IsString() @MaxLength(2000) infoComplementar?: string;
}

export class CancelarNfeDto {
  @IsString() @MinLength(15, { message: 'A justificativa precisa ter ao menos 15 caracteres' }) @MaxLength(255) justificativa: string;
}

export class CartaCorrecaoDto {
  @IsString() @MinLength(15, { message: 'A correção precisa ter ao menos 15 caracteres' }) @MaxLength(1000) correcao: string;
}

export class InutilizarDto {
  @IsIn(['55', '65']) modelo: '55' | '65';
  @IsInt() @Min(1) @Max(999) serie: number;
  @IsInt() @Min(1) @Max(999_999_999) inicio: number;
  @IsInt() @Min(1) @Max(999_999_999) fim: number;
  @IsString() @MinLength(15, { message: 'A justificativa precisa ter ao menos 15 caracteres' }) @MaxLength(255) justificativa: string;
}
