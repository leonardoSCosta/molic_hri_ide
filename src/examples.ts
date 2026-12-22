export interface MolicExample {
  id: string;
  label: string;
  code: string;
  careCode: string;
}

export const EXAMPLES: MolicExample[] = [
  {
    id: 'referencia',
    label: 'Referência (Cruzamento + Figuras 32/33)',
    code: `molic
  opening Start

  scene PrevenirConflito "Prevenir conflito" {
    r: notificar preferência de passagem
  }

  feedback_process AguardandoLiberacao "Aguardando liberação do trajeto"

  fork ForkTrajeto

  scene ForcarPassagem "Forçar Passagem" {
    r: passagem segura forçada
  }

  scene SolicitarPassagem "Solicitar Passagem" {
    r: pedir licença
  }

  scene RetomarNavegacao "Retomar Navegação" {
    r: indicar sucesso
  }

  closing End

  Start --> PrevenirConflito : es: {conflito iminente no cruzamento}

  PrevenirConflito --> AguardandoLiberacao {
    es: {fala concluída}
    perloc: {preferencia=humano}
  }

  AguardandoLiberacao --> ForkTrajeto

  ForkTrajeto --> RetomarNavegacao : es: {conflito evitado}

  ForkTrajeto -.S-> ForcarPassagem {
    precond: {preferencia == robô}
    es: {trajeto bloqueado após <timeout> segundos}
  }

  ForkTrajeto -.P-> SolicitarPassagem {
    precond: {preferencia != robô}
    es: {trajeto bloqueado após <timeout> segundos}
  }

  ForcarPassagem --> RetomarNavegacao : es: {conflito evitado}

  SolicitarPassagem --> AguardandoLiberacao {
    es: {fala concluída}
    perloc: {preferencia=robô}
  }

  RetomarNavegacao --> End : es: _`,
    careCode: `care
  columns 1

  %% Figura 32 – Exemplo de signo multimodal exibido pelo robô
  sign NotificarErroGrave "notificar erro grave" {
    C [par, tw] {
      C [seq, tw'] {
        Mov "Parada brusca"
        AI "Som de erro grave"
      }
      LE "LEDs piscando em vermelho indicando erro"
    }
  }

  %% Figura 33 – Exemplo de signo multimodal capturado pelo sistema de percepção
  sign PassagemLiberada "passagem liberada" {
    E [1, -] {
      C [par, tw] {
        Cam "Pedestre não detectado"
        L "Nenhum obstáculo na região do activity space"
      }
      C [par, tw] {
        Cam "Pedestre detectado"
        Map "Local da detecção fora do activity space"
        L "Nenhum obstáculo na região do activity space"
      }
    }
  }`,
  },
  {
    id: 'cruzamento',
    label: 'Cruzamento Completo (PDF 1)',
    code: `molic
  opening Start

  scene AproximarCruzamento "Aproximar do cruzamento" {
    r: aproximar de ponto cego
  }

  feedback_process PausaPedestres "Pausa para identificação de pedestres ocultos"

  fork ForkCruzamento

  scene PrevenirConflito "Prevenir conflito" {
    r: notificar preferência de passagem
  }

  feedback_process AguardandoLiberacao "Aguardando liberação do trajeto"

  fork ForkTrajeto

  scene ForcarPassagem "Forçar Passagem" {
    r: passagem segura forçada
  }

  scene SolicitarPassagem "Solicitar Passagem" {
    r: pedir licença
  }

  scene RetomarNavegacao "Retomar Navegação" {
    r: indicar sucesso
  }

  closing End

  Start --> AproximarCruzamento : es: {cruzamento detectado em <1,0>m}

  AproximarCruzamento --> PausaPedestres : es: {cruzamento atingido}

  PausaPedestres --> ForkCruzamento

  ForkCruzamento --> RetomarNavegacao : es: {sem risco de conflito}

  ForkCruzamento --> PrevenirConflito : es: {conflito iminente no cruzamento}

  PrevenirConflito --> AguardandoLiberacao {
    es: {fala concluída}
    perloc: {preferencia=humano}
  }

  AguardandoLiberacao --> ForkTrajeto

  ForkTrajeto --> RetomarNavegacao : es: {conflito evitado}

  ForkTrajeto -.S-> ForcarPassagem {
    precond: {preferencia == robô}
    es: {trajeto bloqueado após <timeout> segundos}
  }

  ForkTrajeto -.P-> SolicitarPassagem {
    precond: {preferencia != robô}
    es: {trajeto bloqueado após <timeout> segundos}
  }

  ForcarPassagem --> RetomarNavegacao : es: {conflito evitado}

  SolicitarPassagem --> AguardandoLiberacao {
    es: {fala concluída}
    perloc: {preferencia=robô}
  }

  RetomarNavegacao --> End : es: _`,
    careCode: `care
  columns 2

  sign "aproximar de ponto cego" {
    C [par, tw] {
      MOV "Trajeto no lado social"
      VEL "Velocidade máxima de 0,4 m/s"
      LE "LEDs laterais piscando em amarelo (alerta)"
      IA "Indicando proximidade emitido 1 vez a cada 5s"
    }
  }

  sign "indicar sucesso" {
    C [par, tw] {
      VEL "Restrição de velocidade removida"
      IA "Som indicando sucesso na interação"
      LE "Piscar LEDs em verde"
    }
  }

  sign "notificar preferência de passagem" {
    C [par, tw] {
      LE "LEDs rotacionando em verde"
      E [1, -] {
        F "Depois de você"
        D "Fique à vontade para entrar"
      }
    }
  }

  sign "passagem segura forçada" {
    C [par, tw] {
      VEL "Velocidade máxima de 0,2 m/s"
      LE "Indicação visual de passagem forçada"
      R [seq, tw] {
        F "Com licença, estou passando."
        IA "Alerta similar a um veículo pesado"
      }
    }
  }

  sign "pedir licença" {
    C [par, tw] {
      LE "LEDs pulsando em amarelo"
      E [1, -] {
        F "Por favor, libere a passagem"
        D "Por favor, libere a passagem!"
      }
    }
  }`,
  },
  {
    id: 'corredor',
    label: 'Conflito em Corredor (PDF 2)',
    code: `molic
  opening Start

  scene IniciarCorredor "Iniciar Nav. Soc. no Corredor" {
    mostrar lado de passagem { r: indicar lado de passagem }
  }

  fork ForkLargura

  scene CorredorLargo "Negociar Passagem - C. Largo" {
    ajuste de comportamento { r: passagem normal }
  }

  scene CorredorMedio "Negociar Passagem - C. Médio" {
    ajuste de comportamento { r: passagem estreita }
  }

  scene CorredorEstreito "Negociar Passagem - C. Estreito" {
    ajuste de comportamento { r: passagem muito estreita }
  }

  fork ForkLargo
  fork ForkMedio
  fork ForkEstreito

  scene ReagirViolacao "Reagir à violação social" {
    r: advertir violação social <infração>
  }

  fork ForkViolacao

  scene RetomarNavegacao "Retomar Navegação" {
    r: indicar sucesso
  }

  closing End

  %% Ramo de falha sensorial via acesso ubíquo
  ubiquitous UbiqSensorial
  feedback_process AvaliarTrajetoria "Avaliação da trajetória do pedestre"
  fork ForkSensorial
  scene ComunicarFalha "Comunicar Falha" {
    r: indica falha de percepção
  }
  closing EndSensorial

  Start --> IniciarCorredor {
    es: {pedestre detectado}
    precond: {local: corredor, distancia: < 8,5m [REF]}
  }

  IniciarCorredor --> ForkLargura

  ForkLargura --> RetomarNavegacao : es: {trajeto livre}

  ForkLargura --> CorredorLargo {
    es: {trajeto bloqueado}
    precond: {largura do corredor: > 1,5m}
  }

  ForkLargura --> CorredorMedio {
    es: {trajeto bloqueado}
    precond: {largura do corredor: < 1,5m E > 1,0m}
  }

  ForkLargura --> CorredorEstreito {
    es: {trajeto bloqueado}
    precond: {largura do corredor: < 1,0m}
  }

  CorredorLargo --> ForkLargo
  ForkLargo --> RetomarNavegacao : es: {pedestre ultrapassado}
  ForkLargo -.S-> ReagirViolacao {
    es: {regra de passagem violada}
    perloc: {infração=leve}
  }

  CorredorMedio --> ForkMedio
  ForkMedio --> RetomarNavegacao : es: {pedestre ultrapassado}
  ForkMedio -.S-> ReagirViolacao {
    es: {regra de passagem violada}
    perloc: {infração=médio}
  }

  CorredorEstreito --> ForkEstreito
  ForkEstreito --> RetomarNavegacao : es: {pedestre ultrapassado}
  ForkEstreito -.S-> ReagirViolacao {
    es: {regra de passagem violada}
    perloc: {infração=grave}
  }

  ReagirViolacao --> ForkViolacao
  ForkViolacao --> IniciarCorredor : es: {trajeto bloqueado}
  ForkViolacao --> RetomarNavegacao : es: {pedestre ultrapassado}

  RetomarNavegacao --> End : es: _

  %% Fluxo ubíquo de falha sensorial
  UbiqSensorial --> AvaliarTrajetoria : es: {pedestre perdido}
  AvaliarTrajetoria --> ForkSensorial
  ForkSensorial --> EndSensorial : es: {pedestre saiu do corredor}
  ForkSensorial --> ComunicarFalha : es: {falha sensorial detectada}
  ComunicarFalha --> EndSensorial : es: _`,
    careCode: `care
  columns 2

  sign "indicar lado de passagem" {
    C [seq, tw'] {
      LE "Indicação visual de mudança de direção"
      MOV "Trajeto social no lado correto de passagem"
      R [1, -] {
        F "Passe pelo lado X"
        D "Passe pelo lado X escrito no display"
      }
    }
  }

  sign "indicar passagem livre normal" {
    C [par, tw] {
      VEL "Velocidade máxima de 0,4 m/s"
      LE "Indicação visual de passagem livre"
    }
  }

  sign "indicar passagem livre estreita" {
    C [par, tw] {
      VEL "Velocidade máxima de 0,3 m/s"
      LE "Indicação visual de passagem livre"
    }
  }

  sign "indicar falha de percepção" {
    C [seq, tw'] {
      MOV "Parada brusca durante 2s"
      R [seq, tw] {
        IA "Som indicando falha grave"
        F "Falha detectada"
      }
    }
  }

  sign "advertir violação social <intensidade>" {
    C [par, tw'] {
      MOV "Parada suave durante 3s"
      LE "Piscar LEDs em <amarelo, laranja, vermelho>"
      E [1, -] {
        IA "Som indicando gravidade do erro <intensidade>"
        F "Desculpe pelo incômodo"
      }
    }
  }`,
  },
  {
    id: 'recepcao',
    label: 'Activity Space / Recepção (PDF 3)',
    code: `molic
  opening Start

  scene NavegacaoPassiva "Navegação Passiva" {
    r: navegação social passiva
  }

  closing EndPassivo

  ubiquitous UbiqActivitySpace

  feedback_process RecalcularTrajeto "r: recalculando trajeto"

  fork ForkRecalculo

  scene AproximarActivitySpace "Aproximar do activity space" {
    r: aproximar lentamente
  }

  scene NegociarPassagem "Negociar passagem" {
    r: solicitar passagem
  }

  fork ForkPassagem

  scene AgradecerSeguir "Agradecer e seguir trajeto" {
    r: agradecer
  }

  alert_scene SeguirCautela "Seguir trajeto (c/ cautela)" {
    r: passagem segura forçada
  }

  closing EndActivity

  Start --> NavegacaoPassiva : es: _
  NavegacaoPassiva --> EndPassivo : es: destino atingido

  UbiqActivitySpace --> RecalcularTrajeto : es: passagem por activity space na rota atual
  RecalcularTrajeto --> ForkRecalculo

  ForkRecalculo --> UbiqActivitySpace : es: região evitada com novo trajeto
  ForkRecalculo --> AproximarActivitySpace : es: falha ao evitar região

  AproximarActivitySpace --> NegociarPassagem : es: chegou à fronteira da região
  NegociarPassagem --> ForkPassagem

  ForkPassagem --> AgradecerSeguir : es: passagem liberada
  ForkPassagem --> SeguirCautela : es: passagem não liberada

  AgradecerSeguir --> EndActivity : es: região ultrapassada
  SeguirCautela --> EndActivity : es: região ultrapassada`,
    careCode: `care
  columns 2

  %% Entrada (percepção)
  sign "passagem por activity space na rota atual" {
    C [seq, tw] {
      Cam "Detecção de pedestre"
      Map "Local da detecção é um activity space"
      T "Cruza local do activity space"
    }
  }

  sign "passagem liberada" {
    E [1, -] {
      C [par, tw] {
        Cam "Pedestre não detectado"
        L "Nenhum obstáculo na região do activity space"
      }
      C [par, tw] {
        Cam "Pedestre detectado"
        Map "Local da detecção fora do activity space"
        L "Nenhum obstáculo na região do activity space"
      }
    }
  }

  %% Saída (robô)
  sign "navegação social passiva" {
    C [par, inf] {
      LE "LEDs indicando direção de movimento"
      MOV "Trajetória social pelo módulo SM + ORCA"
    }
  }

  sign "solicitar passagem" {
    C [seq, tw] {
      IA "Indicando chegada"
      LE "LEDs pulsando em amarelo"
      E [1, -] {
        F "Com licença"
        D "Com licença"
      }
    }
  }

  sign "agradecer" {
    C [seq, tw] {
      F "Obrigado!"
      LE "Pulso único em verde"
    }
  }

  sign "passagem segura forçada" {
    C [par, tw'] {
      VEL "Velocidade máxima de 0,2 m/s"
      LE "LEDs formam duas barras de progresso partindo da frente"
      R [seq, tw] {
        F "Com licença, estou passando."
        IA "Alerta similar a um veículo pesado"
      }
    }
  }`,
  },
];
