---
description: "Gate de diseño PREVENTIVO: modela amenazas con STRIDE sobre un DFD del PRD antes de escribir código. Produce docs/security/threat-models/ y devuelve los AC medibles que /spec-lint debe poder verificar. Use post-/prd, pre-/spec-lint, o cuando el user dice 'modelá las amenazas' / 'qué puede salir mal' / 'STRIDE' / 'threat model'."
agent: build
---

# Threat Model Command

Modelar amenazas de: $ARGUMENTS

> **Este gate es PREVENTIVO y de DISEÑO.** Corre **antes** de que exista código, entre `/prd` y `/spec-lint`. Su contrario es `/security` y `security-reviewer`, que auditan código ya escrito. Uno evita el diseño inseguro, el otro lo encuentra tarde y caro.

Cargá el skill `threat-modeling` antes de empezar: ahí están el DFD de 5 elementos, la tabla STRIDE, el scoring y la plantilla del artefacto.

---

## PASO 0 — Localizar el PRD y decidir si aplica

1. Si `$ARGUMENTS` es path/nombre → usarlo.
2. Si no → `docs/prds/*.prd.md` con `Status != COMPLETADO` (el más reciente).
3. Si no hay PRD → *"No hay PRD para modelar. Corre `/prd` primero."* y parar.
4. Leerlo **entero**.
5. **Saltear** (y decirlo en una línea) si: es Q&A, un one-liner, un cambio interno sin usuarios ni datos, o el usuario pidió explícitamente saltar el gate.

## PASO 1 — Alcance y activos

Tres líneas, sin prosa: **qué flujo** se modela (uno), **qué activo** quiere un atacante, y **qué queda fuera**. Si el PRD no declara clasificación de datos, eso es un hallazgo, no una suposición.

## PASO 2 — DFD

Diagrama mermaid con los 5 elementos del skill: entidad externa, proceso, almacén, flujo numerado (`F1`, `F2`…) y **límites de confianza** explícitos. Máximo ~15 elementos; si no entra, partí el modelo en dos.

## PASO 3 — STRIDE por elemento y por cruce de límite

Correr las seis preguntas sobre cada elemento y cada flujo que cruza un límite. Una celda que no aplica se saltea; una pregunta que no se hace, no. Cada amenaza queda con: `T-NN`, elemento, STRIDE, escenario concreto, `L×I`, mitigación y **verificación**.

## PASO 4 — Decidir y verificar

Toda amenaza termina en **eliminada / mitigada / transferida / aceptada** (con dueño y fecha). Sin "pendiente". La columna de verificación es obligatoria: test, gate, aserción en runtime o aceptación escrita. "Validamos la entrada" no es una mitigación.

## PASO 5 — Escribir el artefacto

`docs/security/threat-models/{YYYY-MM-DD_HHMM}-{name}.threat-model.md`, con la plantilla del skill y el top 10 ordenado por score.

## PASO 6 — Devolver los AC al PRD

Convertir el top 3 en criterios medibles y **agregarlos al PRD** (no a un backlog aparte) antes de `/spec-lint`:

```
AC-NN (T-01, Elevation): el usuario del tenant B que pide el recurso del tenant A recibe 404 y el intento queda auditado con actor, tenant y timestamp.
```

Un AC así sobrevive `/spec-lint` (es observable) y se convierte en test en `/verify`. Una amenaza que no llega a un AC no se construye.

---

- Siguiente: `/spec-lint` (gate de calidad del spec, ya con los AC de seguridad) → `/plan docs/prds/{YYYY-MM-DD_HHMM}-{name}.prd.md`
- Si el modelo descubre que el PRD contradice una decisión de arquitectura, registralo con `/change-request` y volvé al PASO 2.
- No es un pentest ni reemplaza `/security`: no ejecuta exploits, no escanea, no toca el código. Si hay código ya escrito, `/security` es el gate, no este.
- Si el repo es público, no publiques endpoints vivos ni debilidades sin mitigar: el artefacto va interno o redactado.
