"""Validação da entrada HTTP; o banco mantém as restrições de armazenamento.

Os nomes dos campos seguem a estrutura original de dados.js para a migração
não exigir conversão manual. Cada erro aponta o campo problemático.
"""
from datetime import date
from math import isfinite

MAX_ID = 2**31 - 1
MAX_NUMBER = 10**12
MAX_ITEMS = 5_000
MAX_TEXT = 500
MAX_NOTES = 4_000
COST_KEYS = ('sementes', 'maoDeObra', 'combustivel', 'manutencao', 'outros')
CATEGORIES = ('Sementes', 'Fertilizantes', 'Defensivos')
MACHINE_STATUS = ('Disponível', 'Em uso', 'Em manutenção')


class ValidationError(ValueError):
    """Um dado fornecido pelo cliente é inválido."""


def fail(path, reason):
    raise ValidationError(f'{path}: {reason}')


def object_fields(value, path, required, optional=()):
    if not isinstance(value, dict):
        fail(path, 'esperado um objeto JSON')
    missing = set(required) - value.keys()
    if missing:
        fail(path, f'campo obrigatório ausente: {sorted(missing)[0]}')
    unknown = value.keys() - set(required) - set(optional)
    if unknown:
        fail(path, f'campo não reconhecido: {sorted(unknown)[0]}')
    return value


def string(value, path, *, required=False, max_length=MAX_TEXT):
    if not isinstance(value, str) or len(value) > max_length:
        fail(path, f'esperado texto com até {max_length} caracteres')
    if required and not value.strip():
        fail(path, 'preencha o campo')
    if '\x00' in value:
        fail(path, 'caractere nulo não permitido')
    # JSON aceita escapes de surrogates isolados. O SQLite/UTF-8 não.
    try:
        value.encode('utf-8')
    except UnicodeEncodeError:
        fail(path, 'texto contém caracteres Unicode inválidos')


def integer(value, path, minimum=0, maximum=MAX_ID):
    # Em Python, bool herda de int; True/False não são IDs nem quantidades.
    if type(value) is not int or not minimum <= value <= maximum:
        fail(path, f'esperado inteiro de {minimum} a {maximum}')
    return value


def number(value, path, *, minimum=0, exclusive=False):
    if type(value) not in (int, float) or not (-MAX_NUMBER <= value <= MAX_NUMBER) or not isfinite(value):
        fail(path, 'esperado um número finito válido')
    if value < minimum or (exclusive and value == minimum):
        comparator = 'maior que' if exclusive else 'maior ou igual a'
        fail(path, f'o valor deve ser {comparator} {minimum}')
    return value


def choice(value, path, choices):
    if value not in choices:
        fail(path, 'valor fora das opções permitidas')


def iso_date(value, path):
    if not isinstance(value, str) or len(value) != 10:
        fail(path, 'use uma data válida no formato AAAA-MM-DD')
    try:
        parsed = date.fromisoformat(value)
    except ValueError:
        fail(path, 'use uma data válida no formato AAAA-MM-DD')
    if parsed.isoformat() != value:
        fail(path, 'use o formato AAAA-MM-DD')
    return parsed


def items(value, path):
    if not isinstance(value, list) or len(value) > MAX_ITEMS:
        fail(path, f'esperada lista com até {MAX_ITEMS} itens')
    return value


def unique_id(entry, path, seen):
    item_id = integer(entry['id'], f'{path}.id', 1)
    if item_id in seen:
        fail(f'{path}.id', 'identificador duplicado')
    seen.add(item_id)
    return item_id


def validate_state(state):
    """Rejeita formatos inválidos sem alterar o objeto recebido.

    Conjuntos guardam os IDs de cada coleção para validar duplicatas e
    referências em tempo linear (sem varrer uma lista interna a cada item).
    """
    object_fields(state, 'data', ('proximoId', 'exemplo', 'fazenda', 'selecionada', 'safras', 'insumos', 'maquinas', 'fornecedores'))
    next_id = integer(state['proximoId'], 'data.proximoId', 1)
    if type(state['exemplo']) is not bool:
        fail('data.exemplo', 'esperado verdadeiro ou falso')
    string(state['fazenda'], 'data.fazenda', required=True)
    selected = integer(state['selecionada'], 'data.selecionada')
    all_ids = set()
    crop_ids = set()
    for index, crop in enumerate(items(state['safras'], 'data.safras')):
        path = f'data.safras[{index}]'
        object_fields(crop, path, ('id', 'talhao', 'cultura', 'area', 'solo', 'manejo', 'unidade', 'produtividade', 'preco', 'observacoes', 'custos', 'etapas'))
        all_ids.add(unique_id(crop, path, crop_ids))
        for key in ('talhao', 'cultura', 'solo', 'manejo', 'unidade'):
            string(crop[key], f'{path}.{key}', required=True)
        for key in ('produtividade', 'preco'):
            number(crop[key], f'{path}.{key}')
        number(crop['area'], f'{path}.area', exclusive=True)
        string(crop['observacoes'], f'{path}.observacoes', max_length=MAX_NOTES)
        costs = object_fields(crop['custos'], f'{path}.custos', COST_KEYS)
        for key in COST_KEYS:
            number(costs[key], f'{path}.custos.{key}')
        step_ids = set()
        for i, step in enumerate(items(crop['etapas'], f'{path}.etapas')):
            step_path = f'{path}.etapas[{i}]'
            object_fields(step, step_path, ('id', 'nome', 'inicio', 'fim'))
            all_ids.add(unique_id(step, step_path, step_ids))
            string(step['nome'], f'{step_path}.nome', required=True)
            start = iso_date(step['inicio'], f'{step_path}.inicio')
            end = iso_date(step['fim'], f'{step_path}.fim')
            if end < start:
                fail(f'{step_path}.fim', 'a data final não pode anteceder a inicial')
    if selected and selected not in crop_ids:
        fail('data.selecionada', 'a safra selecionada não existe')

    supply_ids = set()
    for index, supply in enumerate(items(state['insumos'], 'data.insumos')):
        path = f'data.insumos[{index}]'
        object_fields(supply, path, ('id', 'tipo', 'nome', 'safraId', 'unidade', 'possui', 'precisa', 'preco'))
        all_ids.add(unique_id(supply, path, supply_ids))
        choice(supply['tipo'], f'{path}.tipo', ('fertilizante', 'defensivo'))
        string(supply['nome'], f'{path}.nome', required=True)
        string(supply['unidade'], f'{path}.unidade', required=True)
        if integer(supply['safraId'], f'{path}.safraId', 1) not in crop_ids:
            fail(f'{path}.safraId', 'a safra associada não existe')
        for key in ('possui', 'precisa', 'preco'):
            number(supply[key], f'{path}.{key}')

    machine_ids = set()
    for index, machine in enumerate(items(state['maquinas'], 'data.maquinas')):
        path = f'data.maquinas[{index}]'
        object_fields(machine, path, ('id', 'nome', 'tipo', 'ano', 'horas', 'ultima', 'intervalo', 'status'))
        all_ids.add(unique_id(machine, path, machine_ids))
        for key in ('nome', 'tipo'):
            string(machine[key], f'{path}.{key}', required=True)
        year = integer(machine['ano'], f'{path}.ano', 0, 2100)
        if year and year < 1950:
            fail(f'{path}.ano', 'informe ano entre 1950 e 2100, ou zero se desconhecido')
        hours = number(machine['horas'], f'{path}.horas')
        last = number(machine['ultima'], f'{path}.ultima')
        if last > hours:
            fail(f'{path}.ultima', 'a última revisão não pode superar as horas atuais')
        number(machine['intervalo'], f'{path}.intervalo', minimum=1)
        choice(machine['status'], f'{path}.status', MACHINE_STATUS)

    supplier_ids = set()
    for index, supplier in enumerate(items(state['fornecedores'], 'data.fornecedores')):
        path = f'data.fornecedores[{index}]'
        object_fields(supplier, path, ('id', 'nome', 'categorias', 'contato', 'telefone', 'cidade', 'prazo', 'pagamento', 'nota', 'produtos'))
        all_ids.add(unique_id(supplier, path, supplier_ids))
        string(supplier['nome'], f'{path}.nome', required=True)
        for key in ('contato', 'telefone', 'cidade', 'pagamento'):
            string(supplier[key], f'{path}.{key}')
        string(supplier['produtos'], f'{path}.produtos', max_length=MAX_NOTES)
        cats = items(supplier['categorias'], f'{path}.categorias')
        if not 1 <= len(cats) <= len(CATEGORIES):
            fail(f'{path}.categorias', 'selecione uma ou mais categorias')
        for category in cats:
            choice(category, f'{path}.categorias', CATEGORIES)
        if len(set(cats)) != len(cats):
            fail(f'{path}.categorias', 'categorias duplicadas')
        integer(supplier['prazo'], f'{path}.prazo')
        integer(supplier['nota'], f'{path}.nota', 1, 5)

    if all_ids and next_id < max(all_ids):
        fail('data.proximoId', 'o próximo identificador não pode ser menor que os IDs cadastrados')
    return state


def validate_request(payload):
    object_fields(payload, 'requisição', ('data', 'revision'))
    revision = integer(payload['revision'], 'revision', 0, 2**53 - 1)
    state = validate_state(payload['data'])
    return state, revision
