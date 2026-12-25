---
title: "DPoP and Sender-Constrained Tokens"
date: "2026-11-18T06:42:04+09:00"
---

# DPoP and Sender-Constrained Tokens

- Status: seed
- Added: 2026-11-18
- Source month: 2026-10

## Summary

DPoP binds an OAuth token to an asymmetric key held by the client, a **sender-constraining approach that prevents an attacker who has stolen only the token from replaying it as-is**.

## Why It Matters

The security model of an ordinary Bearer token is simple.

~~~text
whoever holds the token
= whoever can use it
~~~

So if an access/refresh token is stolen, an attacker can replay it until it expires.

DPoP requires, when the token is used, a proof JWT signed by the client with its private key.

~~~text
token
+
matching private key proof
→ request allowed
~~~

Stealing the token alone is not enough.

## Core Concepts

- OAuth 2.0
- bearer token
- sender-constrained token
- asymmetric key pair
- DPoP proof JWT
- JWK thumbprint
- cnf.jkt
- htm / htu
- jti replay protection
- nonce
- token exchange

## Example

Bearer token:

~~~text
client ── bearer token ──> API

attacker steals the token
        ↓
can replay the same token
~~~

DPoP:

~~~text
client
 ├─ token
 └─ private key

request
 ├─ token
 └─ signed DPoP proof
        ↓
API checks the binding between the token and the proof key
~~~

Even if an attacker obtains only the token, without the matching private key they cannot produce a valid proof.

## The Proof Is Also Bound to the Request Itself

A DPoP proof typically contains the following information.

- htm: HTTP method
- htu: target URI
- iat: issued-at
- jti: unique proof identifier

In other words, it is designed so that a single proof is hard to reuse as-is for a different endpoint or a different method.

## Points to Watch in Spring Security

In the Spring Security 7 line, DPoP can be combined with RFC 8693 Token Exchange.

Especially for service-to-service calls, rather than passing the user token downstream as-is:

~~~text
user subject token
+
service actor identity
        ↓ token exchange
narrowed downstream token
        ↓
DPoP-bound to caller key
~~~

it is possible to exchange it for a token with narrowed audience/scope, as above.

Also, in a clustered deployment, if the jti replay cache for DPoP proofs exists only in single-node memory, replay prevention across nodes can break, so whether distributed replay state is needed should be reviewed.

## Limitations

DPoP does not solve all credential theft.

- If the private key is stolen too, the protection weakens.
- It is separate from web session cookie problems.
- nonce/jti/replay cache operation is required.
- Cryptographic verification cost is incurred on every request.

## Confusing Points

- To what extent should DPoP be applied to access tokens versus refresh tokens?
- Where should the replay cache live in a multi-node resource server?
- What are the criteria for choosing between mTLS sender-constrained tokens and DPoP?
- How far should token exchange policy be narrowed in service-to-service delegation?

## Recall

Q. What is the core weakness of a Bearer token?  
A. The party holding the token itself holds the authority to use it.

Q. What does DPoP add?  
A. In addition to the token, a request-bound proof made with the matching private key.

Q. Why can't an attacker who stole only the token use it right away?  
A. Because the API checks the key binding between the token and the proof.

## Related

- OAuth 2.0
- JWS / JWK
- Replay Protection
- Token Exchange
- mTLS
- Idempotency jti

## Sources

- InfoQ, *Google Adopts DPoP to Strengthen OAuth 2.0 against Token Theft and Replay Attacks*  
  <https://www.infoq.com/news/2026/10/google-dpop-oauth2/>
- InfoQ, *Server-Side DPoP and Token Exchange in Spring Security 7*  
  <https://www.infoq.com/articles/spring-security-7-server-side-dpop-token-exchange/>
