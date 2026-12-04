import { IsDecimal, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CreateAmbienteDto {
  @IsUUID()
  clienteId: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  nome: string;

  @IsDecimal()
  metrosQuadrados: string;

  @IsString()
  @MaxLength(50)
  capacidadeTermica: string;

  @IsString()
  @MinLength(2)
  localizacaoInterna: string;

  /** Id do endereço extra do cliente; vazio = endereço principal. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  enderecoId?: string | null;
}
