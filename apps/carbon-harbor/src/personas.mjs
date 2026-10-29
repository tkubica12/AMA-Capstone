// Fictional local demo people. In Azure, Entra assigns the same roles; nobody is selected by the presentation.
export const PERSONAS = Object.freeze({
  operator: Object.freeze({ role: 'operator', name: 'Mariana Silva', initials: 'MS', title: 'Operations',
    duty: 'Collects supplier evidence and reconciles imports', ai: 'AI reads supplier files and flags gaps',
    permissions: 'Review supplier evidence and reconcile imports. Cannot approve funding or file.' }),
  finance: Object.freeze({ role: 'finance', name: 'Sofia Costa', initials: 'SC', title: 'Finance',
    duty: 'Owns exposure, funding and margins', ai: 'Deterministic tools calculate every euro',
    permissions: 'Review exposure, approve funding and approve offers. Cannot sign or file a declaration.' }),
  declarant: Object.freeze({ role: 'declarant', name: 'Miguel Santos', initials: 'MS', title: 'Declarant',
    duty: 'Signs and files the exact declaration', ai: 'Evidence pack assembled automatically',
    permissions: 'Approve the exact declaration and file to the mock registry. Cannot approve funding.' }),
  commercial: Object.freeze({ role: 'commercial', name: 'Inês Ferreira', initials: 'IF', title: 'Commercial',
    duty: 'Finds and prices new business', ai: 'An AI agent scans the market for her',
    permissions: 'Run the opportunity radar and prepare offers. Cannot approve offers, funding or declarations.' }),
});
export const PERSONA_ORDER = Object.freeze(['operator', 'finance', 'declarant', 'commercial']);
export const avatar = person => `<span class="demo-avatar demo-avatar-${person.role}" aria-hidden="true">${person.initials}</span>`;
