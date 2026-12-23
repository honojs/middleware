import { type } from 'arktype'

const personJSONSchema = type({
  name: 'string',
  age: 'number',
})

const postJSONSchema = type({
  id: 'number',
  title: 'string',
})

const idJSONSchema = type({
  id: 'string',
})

const queryNameSchema = type({
  'name?': 'string',
})

const queryPaginationSchema = type({
  page: type('unknown').pipe((p) => Number(p)),
})

const querySortSchema = type({
  order: "'asc'|'desc'",
})

const headerSchema = type({
  'user-agent': 'string',
})

const headerUnionSchema = type({ 'user-agent': 'string' }).or({ 'x-api-key': 'string' })

const headerCheckSchema = type('object').narrow(
  (headers, ctx) => 'authorization' in headers || ctx.mustBe('sent with authorization')
)

const userSchema = type({
  username: type('string.alphanumeric <= 10'),
  password: type('string >= 4').pipe((value) => value.trim()),
  '+': 'reject',
})

export {
  headerCheckSchema,
  headerSchema,
  headerUnionSchema,
  idJSONSchema,
  personJSONSchema,
  postJSONSchema,
  queryNameSchema,
  queryPaginationSchema,
  querySortSchema,
  userSchema,
}
