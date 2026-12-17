---
layout: research
permalink: /rahf/
title: "RAHF"
page_title: "RAHF: Reward-Amplified Human Feedback for Closed-Loop Policy Fine-Tuning"
description: "<h3>NeurIPS 2026</h3>"

authors:
  - { name: "Haoyuan Cai", url: "https://github.com/victorique-de-blois", institution: "" }
  - { name: "Seth Z. Zhao", url: "https://sethzhao506.github.io/", institution: "" }
  - { name: "Jason Zhang", url: "https://www.linkedin.com/in/jasonszhang/", institution: "" }
  - { name: "Bolei Zhou", url: "https://boleizhou.github.io/", institution: "" }

institutions:
  - { name: "Department of Computer Science, University of California, Los Angeles", institution: "" }

code_link: "https://github.com/metadriverse/RAHF"
poster_link: "../assets/projects/rahf/RAHF_Poster.pdf"
video_link: "#demo-video"
pdf_link: "../assets/projects/rahf/RAHF_paper.pdf"

nav: false
---
<style>
  .research-image { display: block; margin: 0 auto 1.3rem; text-align: center; max-width: 100%; }
  .research-image img { display: block; width: 100%; height: auto; }
  .research-image a { display: block; }
  .teaser-player { width: 70%; margin: 0 auto 0.65rem; }
  .teaser-player video { position: static; display: block; width: 100%; height: auto; object-fit: contain; }
  html[data-theme='dark'] .research-image img { background-color: white; }
  @media (max-width: 575.98px) { .research-image, .teaser-player { width: 100% !important; } }
</style>

<div class="teaser-player" id="demo-video">
  <video autoplay loop muted playsinline controls preload="metadata" poster="../assets/projects/rahf/overview-still.jpg" aria-label="Three BridgeSim driving scenarios. Compare pretrained DrivoR, the Stage 1 policy and the full RAHF policy.">
    <source src="../assets/projects/rahf/overview.webm" type="video/webm">
    <source src="../assets/projects/rahf/overview.mp4" type="video/mp4">
    <a href="../assets/projects/rahf/overview.mp4">Download the driving comparison</a>
  </video>
</div>

<!--research-section-splitter-->

## Summary

**Reward-Amplified Human Feedback (RAHF)** teaches a pretrained policy to recover from its own mistakes with one round of human supervision.

* A human takes over when the policy is about to fail, adding recovery actions to the trajectories the policy can learn from.
* In the second round, a **verifiable reward** scores the improved policy’s proposals and chooses which trajectory to execute. This round runs autonomously.
* A **Policy Adaptation Module (PAM)** learns corrections in a parallel planning branch while keeping the pretrained weights frozen.

On BridgeSim-NavHard, human-guided RAHF raises DrivoR’s driving score from **43.02 to 78.90**. A human monitors **3,000 of the 6,000** closed-loop training samples.

<!--research-section-splitter-->

## Motivation: Closed-Loop Post-Training

<figure class="research-image" style="width:92%">
  <a href="../assets/projects/rahf/poster_motivation.png"><img class="my-image" src="../assets/projects/rahf/poster_motivation.png" loading="lazy" alt="Human-in-the-loop methods such as DAgger add new behaviors but need a human to watch all training. RL post-training with a verifiable reward needs no human but gets no signal when all rewards are 0. RAHF uses the human first, then the reward. Goal: teach a pretrained driver to recover from its own mistakes. Question: can simulator rewards cut human monitoring?"></a>
</figure>

A driver trained on expert logs sees what to do when the car is in the right lane and facing the right direction. If its own steering drifts, it can reach a state absent from those logs. At that point even its highest-scoring plan may lead to a collision.

A human can show the agent **how to recover** in such a state. Once the policy can propose a recovery, the simulator can cheaply compare its alternatives for safety, comfort and route progress. RAHF uses that division of labor to turn a small set of interventions into a second round of training data.

<!--research-section-splitter-->

## Key Idea: Reward-Amplified Human Feedback

<figure class="research-image" style="width:100%">
  <a href="../assets/projects/rahf/poster_keyidea.jpg"><img class="my-image" src="../assets/projects/rahf/poster_keyidea.jpg" loading="lazy" alt="Stage 1: a human takes over with a gamepad and adds the turn to the plan set (3K human-monitored steps). Stage 2: no human; the reward scores every proposal, the policy drives the reward-0.98 plan instead of its own reward-0 pick, and trains on every above-average plan (3K steps)."></a>
</figure>

**Stage 1 · Human intervention.** The pretrained policy drives under human supervision. At a takeover, we add the human’s trajectory to the policy’s candidate group and score the group with the verifiable reward. Training on these groups gives the policy a wider range of recovery actions.

**Stage 2 · Reward-amplified rollouts.** At each new state, the improved policy proposes several trajectories. The verifiable reward selects the best one to execute. We keep the entire group and its scores for the next update.

<figure class="research-image" style="width:70%">
  <a href="../assets/projects/rahf/overview.png"><img class="my-image" src="../assets/projects/rahf/overview.png" loading="lazy" alt="A human takes over from the base driving policy. After fine-tuning, a reward selects the best trajectory from the improved policy’s proposals."></a>
</figure>

<figure class="research-image" style="width:90%">
  <a href="../assets/projects/rahf/objective.png"><img class="my-image" src="../assets/projects/rahf/objective.png" loading="lazy" alt="Groups of candidate trajectories are scored in both stages. Above-average candidates become weighted training targets."></a>
</figure>

**Learning from each group.** Above-average candidates receive positive weights based on their reward advantage. The trajectory loss moves the nearest current proposal toward each target. A second loss teaches the policy’s scorer to estimate the reward for every policy proposal. At test time, the learned scorer chooses the action.

**Preserving the pretrained policy.** PAM freezes the perception backbone and original planning head. A trainable copy of the head adds a correction to the original output. Zero-initialized projections let training start from the pretrained behavior.

<figure class="research-image" style="width:78%">
  <a href="../assets/projects/rahf/pam.png"><img class="my-image" src="../assets/projects/rahf/pam.png" loading="lazy" alt="The frozen perception backbone supplies features to a frozen planning head and to a parallel, trainable residual branch."></a>
</figure>

**Driven from the same start.** In a held-out test scene, the pretrained policy leaves the road, the Stage 1 policy hits a car, and RAHF drives through without a failure.

<figure class="research-image" style="width:100%">
  <a href="../assets/projects/rahf/poster_test.jpg"><img class="my-image" src="../assets/projects/rahf/poster_test.jpg" loading="lazy" alt="Driven from the same start: pretrained policy leaves the road, the Stage 1 policy hits a car, RAHF has no failure. A few human corrections, amplified by a cheap reward."></a>
</figure>

<!--research-section-splitter-->

## Results: Driving Score 43.0 → 78.9

**Driving with a human teacher.** We evaluate on 421 held-out BridgeSim-NavHard scenarios. Each fine-tuned model uses the same DrivoR checkpoint and 6,000 closed-loop samples. Driving Score measures route completion together with safety and driving quality.

<figure class="research-image" style="width:100%">
  <a href="../assets/projects/rahf/poster_human.png"><img class="my-image" src="../assets/projects/rahf/poster_human.png" loading="lazy" alt="Driving with a human teacher on NavHard: HG-DAgger 62.92 and PVP 64.04 with 6,000 monitored steps; AWR 65.34 and RAHF 78.90 with 3,000 monitored steps, 13.56 points over AWR."></a>
</figure>

**How much supervision is needed?** RAHF requires about 830 takeover steps during 3,000 monitored steps. PVP uses about 1,290 takeover steps during 6,000 monitored steps. With only Stage 1, RAHF scores 58.31. Applying Stage 2 directly to the pretrained model gives 45.51.

**Driving with OpenPilot supervision.** OpenPilot stands in for the human teacher in Stage 1. In the first 500 Stage 2 steps without the teacher, the driving score rises from 58.7 to 68.9, past the teacher’s 65.4. At 6K steps RAHF reaches 70.9 and leads the best baseline, RWR (63.6), by 7.3.

<figure class="research-image" style="width:100%">
  <a href="../assets/projects/rahf/poster_openpilot.png"><img class="my-image" src="../assets/projects/rahf/poster_openpilot.png" loading="lazy" alt="Driving score against closed-loop training steps with OpenPilot as the teacher: RAHF reaches 70.9 at 6K, above the OpenPilot teacher benchmark 65.4 and the baselines RWR 63.6, HG-DAgger 62.9 and AWR 61.8."></a>
</figure>

**Does the gain transfer?** On hard HUGSIM scenes, the pretrained policy scores 19.4 and RAHF scores **30.3** on the HD-Score metric, after training only in BridgeSim. On RoboSuite Table Wiping, each learned method trains on 5,000 samples. Across 100 evaluation episodes, RAHF succeeds in **93%**, compared with **81%** for reward-weighted regression (RWR) and **79%** for advantage-weighted regression (AWR).

<figure class="research-image" style="width:100%">
  <a href="../assets/projects/rahf/poster_transfer.jpg"><img class="my-image" src="../assets/projects/rahf/poster_transfer.jpg" loading="lazy" alt="Zero-shot HUGSIM driving: the pretrained policy (19.4) hits the car, RAHF (30.3) passes on the left. RoboSuite table wiping: RWR 81%, RAHF 93%."></a>
</figure>

<figure class="research-image" style="width:90%">
  <a href="../assets/projects/rahf/qualitative.png"><img class="my-image" src="../assets/projects/rahf/qualitative.png" loading="lazy" alt="Left, RAHF steers around a truck in MetaDrive. Right, in HUGSIM the pretrained policy collides at four seconds while RAHF passes on the left."></a>
</figure>

<!--research-section-splitter-->

## Related Works from Us

* **[Predictive Preference Learning (NeurIPS 2025)](https://metadriverse.github.io/ppl/)** uses predicted trajectories to help a human anticipate failures and to teach the policy from takeovers.
* **[Adaptive Intervention Mechanism (ICML 2025)](https://metadriverse.github.io/aim/)** learns when a robot should ask a human to take over.
* **[BridgeSim (CoRL 2026)](https://vail-ucla.github.io/BridgeSim/)** reconstructs logged driving scenarios for closed-loop evaluation. RAHF collects its driving rollouts there.

<!--research-section-splitter-->

## Reference

**RAHF: Reward-Amplified Human Feedback for Closed-Loop Policy Fine-Tuning (NeurIPS 2026)**

{% raw %}
```
@inproceedings{cai2026rahf,
  title     = {{RAHF}: Reward-Amplified Human Feedback for Closed-Loop Policy Fine-Tuning},
  author    = {Cai, Haoyuan and Zhao, Seth Z. and Zhang, Jason and Zhou, Bolei},
  booktitle = {Advances in Neural Information Processing Systems},
  year      = {2026}
}
```
{% endraw %}
