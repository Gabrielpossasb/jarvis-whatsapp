import { useState, useEffect, useRef } from "react";

const DURACAO = 200; // ms — precisa bater com as classes duration-200 abaixo

// Modal com animação de abrir/fechar (fade + scale), sem depender de lib externa.
// Mantém o card montado durante a saída pra transição rodar antes de sumir do DOM.
export default function Modal({ open, onClose, children, align = "center" }) {
  const [montado, setMontado] = useState(open);
  const [visivel, setVisivel] = useState(false);

  useEffect(() => {
    if (open) {
      const t = setTimeout(() => {
        setMontado(true);
        requestAnimationFrame(() => requestAnimationFrame(() => setVisivel(true)));
      }, 0);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => {
      setVisivel(false);
      setTimeout(() => setMontado(false), DURACAO);
    }, 0);
    return () => clearTimeout(t);
  }, [open]);

  // O teclado do celular cobre a página sem encolhê-la. A janela passa a ocupar
  // só a parte visível, senão o botão de salvar fica escondido atrás dele.
  const caixa = useRef(null);
  const [area, setArea] = useState(null); // { top, height } com o teclado aberto
  useEffect(() => {
    const vv = window.visualViewport;
    if (!montado || !vv) return;
    const medir = () => {
      const teclado = vv.scale <= 1.01 && window.innerHeight - vv.height > 120;
      setArea(teclado ? { top: Math.round(vv.offsetTop), height: Math.round(vv.height) } : null);
    };
    medir();
    vv.addEventListener("resize", medir);
    vv.addEventListener("scroll", medir);
    return () => {
      vv.removeEventListener("resize", medir);
      vv.removeEventListener("scroll", medir);
    };
  }, [montado]);

  // Ao encolher, o campo em uso pode ter saído da parte visível.
  const altura = area?.height;
  useEffect(() => {
    const campo = document.activeElement;
    if (altura && caixa.current?.contains(campo)) campo.scrollIntoView({ block: "nearest" });
  }, [altura]);

  if (!montado) return null;

  return (
    <div data-janela className={`fixed inset-0 z-50 flex ${align === "bottom" ? "items-end sm:items-center" : "items-center"} justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]`}
      style={area ? { top: area.top, height: area.height, bottom: "auto" } : undefined}>
      <div
        className={`fixed inset-0 bg-black/60 transition-opacity duration-200 ${visivel ? "opacity-100" : "opacity-0"}`}
        onClick={onClose}
      />
      {/* O card encolhe até caber; se ele não tiver miolo rolável, rola inteiro. */}
      <div ref={caixa}
        className={`relative z-10 w-full max-h-full flex flex-col [&>*]:min-h-0 [&>*]:overflow-y-auto transition-all duration-200 ease-out ${
          visivel ? "opacity-100 scale-100 translate-y-0" : "opacity-0 scale-95 translate-y-3"
        }`}>
        {children}
      </div>
    </div>
  );
}
