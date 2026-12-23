// Ícones de traço do menu lateral. Herdam a cor do texto (currentColor), então
// acompanham sozinhos o item ativo e o hover.
const TRACOS = {
  chat: <path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.6-2.9A7.5 7.5 0 1 1 20 11.5Z" />,
  tarefas: <><rect x="4" y="4" width="16" height="16" rx="4" /><path d="m8.5 12.2 2.4 2.4 4.6-5" /></>,
  lancamentos: <><path d="M6 3.5h12v17l-2.4-1.6-2.4 1.6h-2.4l-2.4-1.6L6 20.5Z" /><path d="M9.5 8.5h5M9.5 12.5h5" /></>,
  financeiro: <path d="M4 20h16M7 16.5v-4M12 16.5v-9M17 16.5V10" />,
  faculdade: <><path d="M12 5 2.5 9.5 12 14l9.5-4.5Z" /><path d="M6.5 11.5V16c1.5 1.6 3.3 2.4 5.5 2.4s4-.8 5.5-2.4v-4.5M21.5 9.5V15" /></>,
  configuracoes: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
  sair: <path d="M10 4H6.5A2.5 2.5 0 0 0 4 6.5v11A2.5 2.5 0 0 0 6.5 20H10M15 8l4 4-4 4M19 12H9.5" />,
};

export default function IconeMenu({ nome, className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      className={`shrink-0 ${className}`}>
      {TRACOS[nome]}
    </svg>
  );
}
