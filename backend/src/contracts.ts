import { usernamePattern } from './security.js'

const string = {type:'string'}
const object = (properties: Record<string,unknown>, required = Object.keys(properties)) => ({
  type:'object', properties, required, additionalProperties:false
})
export const loginBody = object({username:{type:'string',pattern:usernamePattern,maxLength:64},password:{type:'string',minLength:1,maxLength:256}})
export const emptyQuery = object({})
export const emptyBody = object({})
export const adminData = object({admin:object({id:{type:'string',format:'uuid'}, username:string, role:{type:'string',enum:['admin','viewer']}}), csrfToken:string})
export const overviewData = object({database:{type:'string',enum:['connected']},version:string})
export const healthData = object({status:{type:'string',enum:['live','ready']}})
export const logoutData = object({loggedOut:{type:'boolean'}})
export const auditData = object({entries:{type:'array',items:object({
  id:string, adminId:{type:'string',nullable:true}, action:string, requestId:string, createdAt:{type:'string',format:'date-time'}
})}})
export const success = (data:unknown) => object({ok:{type:'boolean',enum:[true]},data,requestId:string})
export const failure = object({ok:{type:'boolean',enum:[false]},error:object({code:string,message:string}),requestId:string})
export const responses = (data:unknown) => ({200:success(data), '4xx':failure,'5xx':failure})
export const secured = [{adminCookie:[]}]
