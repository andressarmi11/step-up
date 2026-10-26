import type { CardNetwork } from '@/domain/types';

export const NETWORK_LABEL: Record<CardNetwork, string> = { visa: 'Visa', mc: 'Mastercard', amex: 'American Express' };

/** Visa → Mastercard → Amex → none → Visa (tapping the logo on the open card). */
export function nextNetwork(n: CardNetwork | null | undefined): CardNetwork | null {
  return n === 'visa' ? 'mc' : n === 'mc' ? 'amex' : n === 'amex' ? null : 'visa';
}

/**
 * The network's mark at the card's bottom right. Drawn, not the brands'
 * artwork files: their official assets come with a licence/brand-centre
 * sign-up, so these follow the marks' shapes and colours (MONEDAS-Y-METODOS.md
 * §2) until the official files are added.
 */
export function CardNetworkLogo({ network }: { network: CardNetwork }) {
  if (network === 'visa') {
    return (
      <span role="img" aria-label="Visa" style={{ fontStyle: 'italic', fontWeight: 800, fontSize: 24, letterSpacing: '-.02em', lineHeight: 1, color: '#fff' }}>
        VISA
      </span>
    );
  }
  if (network === 'mc') {
    return (
      <svg role="img" aria-label="Mastercard" width="44" height="28" viewBox="0 0 44 28">
        <circle cx="14" cy="14" r="14" fill="#EB001B" />
        <circle cx="30" cy="14" r="14" fill="#F79E1B" />
        <path d="M22 2.5a14 14 0 0 1 0 23a14 14 0 0 1 0-23z" fill="#FF5F00" />
      </svg>
    );
  }
  return (
    <span role="img" aria-label="American Express" style={{
      display: 'block', background: '#2E77BC', color: '#fff', fontWeight: 800, fontSize: 10, letterSpacing: '.06em',
      padding: '4px 6px', borderRadius: 4, lineHeight: 1.1, textAlign: 'center',
    }}>
      AMERICAN<br />EXPRESS
    </span>
  );
}
