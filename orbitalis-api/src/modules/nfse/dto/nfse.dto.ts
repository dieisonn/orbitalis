import { Transform } from 'class-transformer';
import { IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const vazioParaNull = ({ value }: { value: unknown }) => (value === '' ? null : value);

export class ConfiguracaoFiscalDto {
  @IsOptional() @Transform(vazioParaNull) @Matches(/^\d{14}$/, { message: 'CNPJ: 14 dígitos, só números' }) cnpj?: string | null;
  @IsOptional() @Transform(vazioParaNull) @IsString() @MaxLength(20) inscricaoMunicipal?: string | null;
  @IsOptional() @Transform(vazioParaNull) @Matches(/^\d{7}$/, { message: 'Código IBGE: 7 dígitos' }) codigoIbge?: string | null;
  @IsOptional() @IsIn(['1', '2', '3']) opcaoSimples?: '1' | '2' | '3';
  @IsOptional() @IsIn(['1', '2', '3']) apuracaoSimples?: '1' | '2' | '3';
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) aliquotaSimples?: number;
  @IsOptional() @IsInt() @Min(1) @Max(49999) serie?: number;
  @IsOptional() @IsIn(['restrita', 'producao']) ambiente?: 'restrita' | 'producao';
  @IsOptional() @Transform(vazioParaNull) @Matches(/^\d{6}$/, { message: 'Código de tributação nacional: 6 dígitos' }) codTribNacPadrao?: string | null;
  @IsOptional() @Transform(vazioParaNull) @Matches(/^\d{9}$/, { message: 'NBS: 9 dígitos' }) nbsPadrao?: string | null;
  @IsOptional() @Transform(vazioParaNull) @IsString() @MaxLength(2000) infoComplementar?: string | null;
  /** Último número de DPS/RPS já emitido (vindo de outro sistema): a próxima nota usa o seguinte. Só avança. */
  @IsOptional() @IsInt() @Min(0) @Max(999_999_999) ultimoNumero?: number;
}

export class EnviarCertificadoDto {
  /** Arquivo .pfx/.p12 em base64 */
  @IsString() @MinLength(100) @MaxLength(200_000) arquivoBase64!: string;
  @IsString() @MinLength(1) @MaxLength(200) senha!: string;
}

export class CriarNotaDto {
  @IsUUID() clienteId!: string;
  @IsOptional() @IsUUID() orcamentoId?: string;
  @IsOptional() @IsUUID() ordemServicoId?: string;
  /** Tomador diferente do cadastro do cliente (outro CPF/CNPJ do mesmo cliente) ou cliente ainda sem documento */
  @IsOptional() @Matches(/^\d{11}(\d{3})?$/, { message: 'CPF (11) ou CNPJ (14 dígitos), só números' }) tomadorDocumento?: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(300) tomadorNome?: string;
  /** Grava o CPF/CNPJ informado no cadastro do cliente (só se ele ainda não tiver um) */
  @IsOptional() @IsBoolean() salvarDocumentoNoCliente?: boolean;
  @IsString() @MinLength(5) @MaxLength(2000) descricao!: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(999_999_999.99) valor!: number;
  @Matches(/^\d{6}$/, { message: 'Código de tributação nacional: 6 dígitos' }) codTribNac!: string;
  @IsOptional() @Transform(vazioParaNull) @Matches(/^\d{9}$/, { message: 'NBS: 9 dígitos' }) nbs?: string | null;
  /** Data da prestação (AAAA-MM-DD); padrão = hoje */
  @IsOptional() @IsDateString() competencia?: string;
}

export class CancelarNotaDto {
  @IsOptional() @IsIn(['1', '2', '9']) codigo?: '1' | '2' | '9';
  @IsString() @MinLength(15, { message: 'O motivo precisa ter ao menos 15 caracteres' }) @MaxLength(255) motivo!: string;
}
