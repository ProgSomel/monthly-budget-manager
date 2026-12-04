// Evaluates the calculator's expressions: + - * / ( ) % and decimals.
// Percent works like a phone calculator: 200 + 10% = 220, 200 * 10% = 20.

/** @returns {number|null} null when the expression is incomplete or invalid */
export function evaluate(expr) {
  // Ignore an operator still waiting for its next number, so "12+" shows 12.
  const src = expr.replace(/\s+/g, "").replace(/[-+*/(]+$/, "");
  const tokens = src.match(/(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?|[-+*/()%]/g) || [];
  if (!tokens.length || tokens.join("") !== src) return null;

  let i = 0;
  let bad = false;

  // Each parser returns { v, pct }; pct marks a bare "10%" for parseSum.
  const parseSum = () => {
    let left = parseProduct();
    while (tokens[i] === "+" || tokens[i] === "-") {
      const sign = tokens[i++] === "+" ? 1 : -1;
      const right = parseProduct();
      left = { v: left.v + sign * (right.pct ? left.v * right.v : right.v) };
    }
    return left;
  };
  const parseProduct = () => {
    let left = parseUnary();
    while (tokens[i] === "*" || tokens[i] === "/") {
      const op = tokens[i++];
      const right = parseUnary();
      left = { v: op === "*" ? left.v * right.v : left.v / right.v };
    }
    return left;
  };
  const parseUnary = () => {
    if (tokens[i] === "-") { i++; return { v: -parseUnary().v }; }
    let out;
    if (tokens[i] === "(") {
      i++;
      out = { v: parseSum().v };
      if (tokens[i] === ")") i++;
      else if (i < tokens.length) bad = true; // a missing final ")" is fine
    } else {
      out = { v: Number(tokens[i++]) };
    }
    while (tokens[i] === "%") { i++; out = { v: out.v / 100, pct: true }; }
    return out;
  };

  const { v } = parseSum();
  if (bad || i < tokens.length || !Number.isFinite(v)) return null;
  return Number(v.toPrecision(12)); // hides float noise such as 0.1 + 0.2
}

/** Adds one key press to the expression, keeping it well-formed. */
export function pressKey(expr, key) {
  if (expr.length >= 60) return expr;
  if ("+-*/".includes(key)) {
    if (!expr || expr.endsWith("(")) return key === "-" ? expr + key : expr;
    const trimmed = expr.replace(/[-+*/]+$/, ""); // a new operator replaces the last one
    return trimmed ? trimmed + key : expr;
  }
  if (key === "%" || key === ")") return /[\d.%)]$/.test(expr) ? expr + key : expr;
  // After a closed value, a number or "(" means multiply.
  const joined = /[%)]$/.test(expr) || (key === "(" && /[\d.]$/.test(expr)) ? `${expr}*` : expr;
  if (key === ".") {
    const num = /[\d.]*$/.exec(joined)[0];
    if (num.includes(".")) return expr;
    return joined + (num ? "." : "0.");
  }
  return joined + key;
}
