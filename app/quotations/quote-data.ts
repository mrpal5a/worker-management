export const defaults = {
  company: '',
  contact: '',
  units: ['Per Inch', 'Mtr', 'Per Inch/Dia', 'Sq.Ft', 'Kg', 'Nos', 'Job'],
  terms:
    'Payment due within 10 days of bill submission.\nTaxes extra as applicable.',
};

export function displayedTerms(q: {
  priced: boolean;
  gst: string;
  terms: string;
}) {
  return q.priced && Number(q.gst) > 0 && q.terms === defaults.terms
    ? q.terms.split('\n')[0]
    : q.terms;
}
