---
title: "Reproducible Builds"
date: "2026-11-18T06:42:07+09:00"
---

# Reproducible Builds

- Status: seed
- Added: 2026-11-18
- Source month: 2026-10

## Summary

"Works on my machine" is not simply an environment problem; it is **a signal that some of the inputs affecting the build and runtime results are hidden outside the versioned/declarative system**.

## Why It Matters

Even with the same source code, results can differ if any of the following differ.

- runtime / compiler version
- CPU architecture
- native library
- filesystem semantics
- locale / timezone
- certificate store
- environment variable
- dependency resolution
- build tool version

If these values exist implicitly on a workstation, the workstation itself becomes a hidden dependency.

## Core Concepts

- reproducible build
- hermetic build
- pinned toolchain
- lockfile
- immutable image
- devcontainer
- build sandbox
- environment drift

## Example

On the surface:

~~~text
git checkout same SHA
./gradlew build
~~~

but it succeeds for developer A and fails in CI.

In reality, there were more inputs:

~~~text
source SHA
+ JDK 27.0.x
+ locale ko_KR
+ native lib v1
+ ~/.gradle cache state
+ OS filesystem behavior
~~~

A reproducible system therefore declares as many of the actual inputs as possible.

~~~text
source
+ pinned runtime
+ pinned dependencies
+ explicit build image
+ controlled environment
→ same build behavior
~~~

## Hermetic and Reproducible Are Not Exactly the Same Thing

- reproducible: Can the same result be produced again from the same inputs?
- hermetic: Does the build depend on undeclared external state?

The greater the hermeticity, the easier it is to achieve reproducibility.

## Practical Measures

- exact JDK/toolchain pinning
- dependency lock
- digest-pinned container image
- include the actual inputs in the build cache key
- devcontainer / Nix / Bazel-style sandbox
- specify timezone/locale explicitly
- restrict network access

## Confusing Points

- How far is a fully hermetic build worth the cost for a given project?
- How should architecture-specific native dependencies be included in the reproducibility contract?
- How can a build cache and reproducibility verification be maintained at the same time?

## Recall

Q. What is the structural cause of "Works on my machine"?  
A. Hidden environment inputs that determine the execution result exist.

Q. Is it enough for only the source code to be in version control?  
A. No. The toolchain, dependencies, and runtime environment also affect the result.

Q. What is the goal of a hermetic build?  
A. To prevent undeclared external state from affecting the build result.

## Related

- CI/CD
- Build Cache
- Supply Chain
- Dev Container
- Toolchain Pinning

## Sources

- DZone, *"Works on My Machine" Is an Architecture Problem*  
  <https://dzone.com/articles/works-on-my-machine-architecture>
