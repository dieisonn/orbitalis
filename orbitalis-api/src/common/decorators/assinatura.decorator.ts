import { SetMetadata } from '@nestjs/common';

export const PERMITE_SEM_ASSINATURA = 'permiteSemAssinatura';
/** Rota liberada mesmo com a assinatura da empresa vencida (cobrança, sessão). */
export const PermiteSemAssinatura = () => SetMetadata(PERMITE_SEM_ASSINATURA, true);
