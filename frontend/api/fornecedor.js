export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }

  const nome = process.env.JOISMART_FORNECEDOR_NOME?.trim();
  const cpf = process.env.JOISMART_FORNECEDOR_CPF?.trim().replace(/[.\-\s]/g, '');
  const endereco = process.env.JOISMART_FORNECEDOR_ENDERECO?.trim();
  if (!nome || !cpf || !/^\d{11}$/.test(cpf) || !endereco) return res.status(204).end();

  return res.status(200).json({
    nome,
    cpf: cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4'),
    endereco,
  });
}
