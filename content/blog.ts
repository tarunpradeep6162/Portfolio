export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  description: string;
  excerpt: string;
  content: string;
  author: string;
  date: string;
  tags: string[];
  featured?: boolean;
  image?: string;
  readingTime: number;
}

/**
 * Write-ups of work that is documented in content/projects.ts and in the
 * linked repositories. Code samples are taken from those repositories.
 * Nothing here may go beyond what those two sources show.
 */
export const blogPosts: BlogPost[] = [
  {
    id: "1",
    slug: "proving-a-sonarqube-gate-blocks",
    title: "I broke my own tests to prove the quality gate works",
    description:
      "A SonarQube Quality Gate that has only ever passed proves nothing. How I made two Jenkins pipelines fail on purpose, and what stopped when they did.",
    excerpt: "A gate that has only ever passed proves nothing, so I made mine fail on purpose.",
    author: "Tarun Pradeep B",
    date: "2026-12-23",
    tags: ["Jenkins", "SonarQube", "CI/CD"],
    featured: true,
    readingTime: 3,
    content: `
I built two Jenkins pipelines, one for a Python app tested with pytest and one for a Node.js app tested with Jest. Both follow the same order: run the tests, measure coverage, send the results to SonarQube, wait for its verdict, and only then build a Docker image.

The first runs were green. That told me the happy path worked. It did not tell me whether a bad build would be stopped.

## The gate

I set custom Quality Gates in SonarQube. A build fails if overall coverage drops below 80%, or if duplicated lines go above 3%.

SonarQube deciding "no" is only half of it. Jenkins has to act on that answer. This is the stage that does it, the same in both pipelines:

\`\`\`groovy
stage('Quality Gate') {
    steps {
        timeout(time: 10, unit: 'MINUTES') {
            script {
                def qg = waitForQualityGate()

                echo "Quality Gate Status: \${qg.status}"

                if (qg.status != 'OK') {
                    error "Quality Gate failed: \${qg.status}"
                }
            }
        }
    }
}
\`\`\`

The \`error\` call is the important line. Without it, the pipeline would print the bad status and carry on to the Docker stages.

A webhook from SonarQube to Jenkins delivers the result, so the pipeline is told the answer instead of polling for it. The timeout is there so a missing answer cannot hold the build forever.

## Making it fail

I cut each test suite down to a single test. The remaining test still passed, so the test stage stayed green. But coverage fell to 50%.

- SonarQube returned **ERROR**.
- Jenkins failed the build at the Quality Gate stage.
- Docker Build and Docker Test were both skipped.

Then I put the full suites back. Coverage returned to 100%, the gate went back to OK, and the images built.

This is the difference between "tests pass" and "the code is tested". With one test left, every test passed. Only the coverage threshold noticed that half the code was no longer checked.

## Two details that mattered

- **Each language reports coverage in its own format.** Python produces \`coverage.xml\`, Node.js produces an LCOV file, and each needs its own SonarQube setting pointing to it.
- **The project key must match exactly.** My Node.js analysis needed its key lined up with the one SonarQube displayed.

The analysis tokens are stored as Jenkins secret-text credentials, so they never appear in the Jenkinsfile or the repository.

## What I took from it

A safety check is only proven once you have watched it refuse something. Making it fail belongs in the setup, not in a later audit.

The full case study, with screenshots of the gate and its conditions, is [here](/work/jenkins-sonarqube-quality-gates). Both pipelines are public: [Python](https://github.com/tarunpradeep6162/python-sonarqube-jenkins) and [Node.js](https://github.com/tarunpradeep6162/nodejs-sonarqube-jenkins).
`,
  },
  {
    id: "2",
    slug: "ecr-without-access-keys",
    title: "NoCredentials: pushing to Amazon ECR without storing a key",
    description:
      "My first ECR command failed with NoCredentials. The quick fix was an access key. I attached an IAM role instead, then split push and pull between two hosts.",
    excerpt: "The quick fix for NoCredentials is an access key. I used an IAM role instead.",
    author: "Tarun Pradeep B",
    date: "2026-12-23",
    tags: ["AWS", "Docker", "Jenkins"],
    readingTime: 3,
    content: `
I had a small Java 21 service, built with Maven and packaged in Docker. The goal was to store versioned images in a private Amazon ECR repository, run them on a second EC2 instance, and let Jenkins publish new versions.

The first ECR commands failed with \`NoCredentials\`.

## Why it failed

The EC2 instance had no IAM role attached, so the AWS CLI had no identity to use. The fast way past that error is to create an access key and paste it in with \`aws configure\`. It works, and it leaves a long-lived secret sitting on a server.

I attached a role to the instance instead, and then asked AWS who I was:

\`\`\`bash
aws sts get-caller-identity
\`\`\`

When that returned the role, the ECR commands had what they needed. No key was created, so there is no key to leak or rotate.

## Two hosts, two roles

The build host and the deployment host do different jobs, so they get different permissions:

- **Build and Jenkins host:** a role that can build and push images.
- **Deployment host:** \`AmazonEC2ContainerRegistryPullOnly\`. It can pull an image and run it. It cannot push one.

If the deployment host were compromised, its role could not be used to replace the images in the registry.

## Letting Jenkins do it

Pushing by hand did not prove that Jenkins could. Jenkins runs as its own service account, so before running the pipeline I checked that this account had Docker, the role, and ECR access.

The version is a build parameter, so a new release needs no change to the Jenkinsfile. It is validated before Docker builds anything:

\`\`\`groovy
if (!(imageTag ==~ /^[0-9]+\\.[0-9]+(\\.[0-9]+)?$/)) {
    error "Invalid IMAGE_TAG: \${imageTag}. Use 1.0, 1.1, 1.2, etc."
}
\`\`\`

I pushed 1.0 and 1.1 manually, ran 1.1 on the second host, and Jenkins built and pushed 1.2.

## What the registry told me

I turned on scan-on-push, so every image is checked when it arrives. The scan of 1.1 was not clean: **4 critical and 27 high** findings, plus 28 medium, 13 low and 5 undefined.

That was useful to see. The application was a few lines of Java, but an image also carries everything underneath the application, and the scan covers all of it.

A lifecycle policy keeps the latest 5 images and expires the rest, so old versions do not pile up.

## What I took from it

An error about missing credentials is usually a question about identity. Before adding a secret, check who the machine is supposed to be.

The full case study, with the pipeline and scan output, is [here](/work/aws-ecr-java-delivery).
`,
  },
  {
    id: "3",
    slug: "refuse-unless-exactly-one-match",
    title: "Exactly one match, or do nothing: safe stop and start for EC2",
    description:
      "Automating EC2 stop and start is easy. Being sure it never touches the wrong server is the real work. The rules I put in front of every action.",
    excerpt: "Being sure automation never touches the wrong server is the real work.",
    author: "Tarun Pradeep B",
    date: "2026-12-23",
    tags: ["Jenkins", "AWS", "Automation"],
    readingTime: 2,
    content: `
I wrote a Jenkins pipeline that starts, stops or restarts the DEV, QA or PROD EC2 instance. You pick an environment and an action from two lists and press build. Nobody needs AWS console access to use it.

The AWS commands were the simple part. The question that shaped the pipeline was: what happens if it picks the wrong instance?

## Find by tag, not by ID

Instance IDs hardcoded in a pipeline go stale when an instance is replaced. So each instance carries an \`Environment\` tag, and the pipeline looks up its target by that tag on every run.

That creates a new risk. A tag can be missing, or copied to a second machine by mistake.

## Refuse when unsure

So the pipeline acts only when the lookup returns **exactly one** instance.

- No match: stop.
- More than one match: stop.
- An environment or action that is not on the list: stop.

Each of these ends the run before any start or stop command is sent. Choosing the first result from a list of two would work most of the time, and that is what makes it dangerous.

## Report what really happened

A stop command returns before the instance has stopped. Reading the state straight afterwards can show \`stopping\`, which says little about how it ended.

The AWS CLI has waiters for this:

\`\`\`bash
aws ec2 wait instance-stopped --instance-ids "$INSTANCE_ID"
\`\`\`

The pipeline records the state before it acts, waits for the instance to settle, and then prints a before and after summary. Each run leaves its own record in the Jenkins log.

## No keys here either

The Jenkins controller uses an IAM role attached to its EC2 instance. There is no IAM user and no stored key, the same approach I describe in [the ECR write-up](/blog/ecr-without-access-keys).

## What I took from it

For a script that can stop a production server, the most important feature is knowing when not to run. Failing and making someone look is better than guessing.

The case study also covers the second half of this work, routing Docker and Maven stages to separate build agents: [read it here](/work/jenkins-ec2-control-multi-agent).
`,
  },
];
