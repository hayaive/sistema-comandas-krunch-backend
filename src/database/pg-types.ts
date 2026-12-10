import { types } from 'pg';

/* pg devuelve numeric (1700) y bigint (20) como string. Aquí los montos son
   numeric(≤14,2|4) y los conteos son pequeños: caben exactos en un double.
   ponytail: parser global; pasar a decimal.js si algún día hay montos > 2^53 centavos. */
types.setTypeParser(1700, (v) => parseFloat(v));
types.setTypeParser(20, (v) => parseInt(v, 10));
