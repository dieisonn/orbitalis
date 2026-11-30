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
  /** Regime especial de tributação do ISS (0 = nenhum) */
  @IsOptional() @IsIn(['0', '1', '2', '3', '4', '5', '6', '9']) regimeEspecial?: string;
  /** Alíquota padrão do ISS (%, até 5); vazio = a do município no sistema nacional */
  @IsOptional() @Transform(vazioParaNull) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(5) issAliquota?: number | null;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) pisAliquota?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) cofinsAliquota?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) irrfAliquota?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) csllAliquota?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) inssAliquota?: number;
  @IsOptional() @IsInt() @Min(1) @Max(49999) serie?: number;
  @IsOptional() @IsIn(['restrita', 'producao']) ambiente?: 'restrita' | 'producao';
  @IsOptional() @Transform(vazioParaNull) @Matches(/^\d{6}$/, { message: 'Código de tributação nacional: 6 dígitos' }) codTribNacPadrao?: string | null;
  @IsOptional() @Transform(vazioParaNull) @Matches(/^\d{9}$/, { message: 'NBS: 9 dígitos' }) nbsPadrao?: string | null;
  @IsOptional() @Transform(vazioParaNull) @IsString() @MaxLength(2000) infoComplementar?: string | null;
  /** Informar IBS/CBS já agora (obrigatório só a partir de 01/01/2027); serve para testar na produção restrita */
  @IsOptional() @IsBoolean() ibsCbsAntecipar?: boolean;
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
  @IsOptional() @Transform(vazioParaNull) @IsString() @MaxLength(15) tomadorIm?: string | null;
  @IsOptional() @Transform(vazioParaNull) @IsString() @MaxLength(80) tomadorEmail?: string | null;
  @IsOptional() @Transform(vazioParaNull) @Matches(/^\d{8,13}$/, { message: 'Telefone: só números, com DDD' }) tomadorTelefone?: string | null;
  @IsOptional() @Transform(vazioParaNull) @Matches(/^\d{8}$/, { message: 'CEP: 8 dígitos' }) tomadorCep?: string | null;
  @IsOptional() @Transform(vazioParaNull) @IsString() @MaxLength(255) tomadorLogradouro?: string | null;
  @IsOptional() @Transform(vazioParaNull) @IsString() @MaxLength(60) tomadorNumero?: string | null;
  @IsOptional() @Transform(vazioParaNull) @IsString() @MaxLength(156) tomadorComplemento?: string | null;
  @IsOptional() @Transform(vazioParaNull) @IsString() @MaxLength(60) tomadorBairro?: string | null;
  @IsOptional() @Transform(vazioParaNull) @IsString() @MaxLength(60) tomadorCidade?: string | null;
  @IsOptional() @Transform(vazioParaNull) @Matches(/^[A-Za-z]{2}$/, { message: 'UF: 2 letras' }) tomadorUf?: string | null;
  @IsOptional() @Transform(vazioParaNull) @Matches(/^\d{7}$/, { message: 'Código IBGE do município: 7 dígitos' }) tomadorCodMunicipio?: string | null;
  /** IBGE do município onde o serviço foi prestado (padrão: o do prestador) */
  @IsOptional() @Transform(vazioParaNull) @Matches(/^\d{7}$/, { message: 'Código IBGE do local da prestação: 7 dígitos' }) localPrestacaoIbge?: string | null;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999.99) desconto?: number;
  /** ISS retido pelo tomador (tpRetISSQN = 2) */
  @IsOptional() @IsBoolean() issRetido?: boolean;
  /** Alíquota do ISS desta nota (%, até 5); vazio = a padrão da configuração */
  @IsOptional() @Transform(vazioParaNull) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(5) issAliquota?: number | null;
  /** Retenções federais pelo tomador (regime normal) */
  @IsOptional() @IsBoolean() retPisCofins?: boolean;
  @IsOptional() @IsBoolean() retIrrf?: boolean;
  @IsOptional() @IsBoolean() retCsll?: boolean;
  @IsOptional() @IsBoolean() retInss?: boolean;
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
