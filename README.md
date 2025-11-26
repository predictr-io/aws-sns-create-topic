# AWS SNS Create Topic

A GitHub Action to create AWS SNS topics. Seamlessly integrate topic creation into your CI/CD workflows with support for standard and FIFO topics.

## Features

- **Create topics** - Create standard or FIFO SNS topics
- **Skip if exists** - Optionally succeed without error if topic already exists
- **FIFO support** - Full support for FIFO topics with content-based deduplication
- **Display names** - Set human-readable display names for topics
- **Tags** - Support for topic tagging
- **Encryption** - Support for KMS server-side encryption
- **Simple integration** - Easy to use in GitHub Actions workflows

## Prerequisites

Configure AWS credentials before using this action.

### Option 1: AWS Credentials (Production)

Use `aws-actions/configure-aws-credentials@v4` for real AWS environments:

```yaml
- name: Configure AWS Credentials
  uses: aws-actions/configure-aws-credentials@v4
  with:
    role-to-assume: arn:aws:iam::123456789012:role/my-github-actions-role
    aws-region: us-east-1
```

### Option 2: LocalStack (Testing)

Use LocalStack as a service container for local testing:

```yaml
jobs:
  test:
    runs-on: ubuntu-latest
    services:
      localstack:
        image: localstack/localstack
        ports:
          - 4566:4566
        env:
          SERVICES: sns
    steps:
      - name: Create topic in LocalStack
        uses: predictr-io/aws-sns-create-topic@v1
        env:
          AWS_ENDPOINT_URL: http://localhost:4566
          AWS_ACCESS_KEY_ID: test
          AWS_SECRET_ACCESS_KEY: test
          AWS_DEFAULT_REGION: us-east-1
        with:
          topic-name: 'test-topic'
          topic-type: 'standard'
```

## Usage

### Create Standard Topic

Create a basic standard SNS topic:

```yaml
- name: Create SNS topic
  uses: predictr-io/aws-sns-create-topic@v1
  with:
    topic-name: 'my-topic'
    topic-type: 'standard'
```

### Create FIFO Topic

Create a FIFO topic:

```yaml
- name: Create FIFO topic
  uses: predictr-io/aws-sns-create-topic@v1
  with:
    topic-name: 'my-topic.fifo'
    topic-type: 'fifo'
```

### Create Topic with Skip-If-Exists

Create a topic but succeed without error if it already exists:

```yaml
- name: Create topic (idempotent)
  uses: predictr-io/aws-sns-create-topic@v1
  with:
    topic-name: 'my-topic'
    topic-type: 'standard'
    skip-if-exists: 'true'
```

### Create Topic with Display Name

Create a topic with a human-readable display name:

```yaml
- name: Create topic with display name
  uses: predictr-io/aws-sns-create-topic@v1
  with:
    topic-name: 'notifications-topic'
    topic-type: 'standard'
    display-name: 'Application Notifications'
```

### Create FIFO Topic with Content-Based Deduplication

Create a FIFO topic with content-based deduplication:

```yaml
- name: Create FIFO topic with deduplication
  uses: predictr-io/aws-sns-create-topic@v1
  with:
    topic-name: 'my-events.fifo'
    topic-type: 'fifo'
    content-based-deduplication: 'true'
```

### Create Topic with Tags

Create a topic with tags:

```yaml
- name: Create tagged topic
  uses: predictr-io/aws-sns-create-topic@v1
  with:
    topic-name: 'my-topic'
    topic-type: 'standard'
    tags: |
      {
        "Environment": "production",
        "Team": "backend",
        "Project": "my-app"
      }
```

### Create Topic with KMS Encryption

Create a topic with server-side encryption:

```yaml
- name: Create encrypted topic
  uses: predictr-io/aws-sns-create-topic@v1
  with:
    topic-name: 'secure-topic'
    topic-type: 'standard'
    kms-master-key-id: 'alias/aws/sns'
```

### Complete Pipeline Example

Create topic and use outputs:

```yaml
name: Setup Infrastructure

on:
  push:
    branches: [main]

jobs:
  setup:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Configure AWS
        uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: ${{ secrets.AWS_ROLE_ARN }}
          aws-region: us-east-1

      - name: Create SNS topic
        id: create-topic
        uses: predictr-io/aws-sns-create-topic@v1
        with:
          topic-name: 'deployment-topic.fifo'
          topic-type: 'fifo'
          skip-if-exists: 'true'
          content-based-deduplication: 'true'
          tags: |
            {
              "Environment": "production",
              "ManagedBy": "github-actions"
            }

      - name: Save topic ARN
        run: |
          echo "Topic ARN: ${{ steps.create-topic.outputs.topic-arn }}"
          echo "Created: ${{ steps.create-topic.outputs.created }}"

      - name: Update config
        run: |
          echo "TOPIC_ARN=${{ steps.create-topic.outputs.topic-arn }}" >> $GITHUB_ENV
```

## Inputs

### Required Inputs

| Input | Description |
|-------|-------------|
| `topic-name` | SNS topic name (must end with `.fifo` for FIFO topics) |

### Optional Inputs

| Input | Description | Default |
|-------|-------------|---------|
| `topic-type` | Topic type: `standard` or `fifo` | `standard` |
| `skip-if-exists` | If `true`, succeed without error if topic already exists | `false` |
| `display-name` | Human-readable name for the topic | - |
| `content-based-deduplication` | Enable content-based deduplication for FIFO topics | `false` |
| `tags` | Topic tags as JSON object | - |
| `kms-master-key-id` | AWS KMS master key ID for encryption | - |

## Outputs

| Output | Description |
|--------|-------------|
| `topic-arn` | ARN of the created SNS topic |
| `created` | Whether the topic was newly created (`true`) or already existed (`false`) |

## Topic Types

### Standard Topic

Default topic type with unlimited throughput and at-least-once delivery:

```yaml
topic-name: 'my-standard-topic'
topic-type: 'standard'
```

### FIFO Topic

First-In-First-Out topic with exactly-once processing and ordering:

```yaml
topic-name: 'my-fifo-topic.fifo'
topic-type: 'fifo'
```

**Note:** FIFO topic names **must** end with `.fifo` suffix.

## Skip If Exists

Control behavior when topic already exists:

- **`skip-if-exists: 'false'`** (default): Action fails if topic exists
- **`skip-if-exists: 'true'`**: Action succeeds if topic exists, returns existing topic ARN

Example with skip-if-exists:

```yaml
- name: Create topic (idempotent)
  id: topic
  uses: predictr-io/aws-sns-create-topic@v1
  with:
    topic-name: 'my-topic'
    skip-if-exists: 'true'

- name: Check if created
  run: |
    if [ "${{ steps.topic.outputs.created }}" == "true" ]; then
      echo "Topic was newly created"
    else
      echo "Topic already existed"
    fi
```

## Tags Format

Tags must be provided as a JSON object:

```yaml
tags: |
  {
    "Environment": "production",
    "Team": "platform",
    "CostCenter": "engineering"
  }
```

## FIFO Topic Options

### Content-Based Deduplication

Automatically deduplicate messages based on content hash:

```yaml
content-based-deduplication: 'true'
```

When enabled, publishers don't need to provide deduplication IDs when publishing messages.

## Encryption

Enable server-side encryption with KMS:

```yaml
kms-master-key-id: 'arn:aws:kms:us-east-1:123456789012:key/12345678-1234-1234-1234-123456789012'
```

You can also use KMS aliases:

```yaml
kms-master-key-id: 'alias/aws/sns'
```

## Error Handling

The action handles common scenarios:

- **Invalid topic name**: Fails with validation error
- **FIFO naming mismatch**: Fails if FIFO topic doesn't end with `.fifo`
- **Topic already exists**: Fails unless `skip-if-exists` is `true`
- **AWS permission errors**: Fails with AWS SDK error message
- **Invalid parameters**: Fails with validation error for invalid values

## Development

### Setup

Clone and install dependencies:

```bash
git clone https://github.com/predictr-io/aws-sns-create-topic.git
cd aws-sns-create-topic
npm install
```

### Development Scripts

```bash
# Build the action (compile TypeScript + bundle with dependencies)
npm run build

# Run TypeScript type checking
npm run type-check

# Run ESLint
npm run lint

# Run all checks (type-check + lint)
npm run check
```

### Build Process

The build process uses `@vercel/ncc` to compile TypeScript and bundle all dependencies into a single `dist/index.js` file:

```bash
npm run build
```

**Output:**
- `dist/index.js` - Bundled action (includes AWS SDK)
- `dist/index.js.map` - Source map for debugging
- `dist/licenses.txt` - License information for bundled dependencies

**Important:** The `dist/` directory **must be committed** to git. GitHub Actions runs the compiled code directly from the repository.

### Making Changes

1. **Edit source files** in `src/`
2. **Run checks** to validate:
   ```bash
   npm run check
   ```
3. **Build** to update `dist/`:
   ```bash
   npm run build
   ```
4. **Test locally** (optional) - Use [act](https://github.com/nektos/act) or create a test workflow
5. **Commit everything** including `dist/`:
   ```bash
   git add src/ dist/
   git commit -m "Description of changes"
   ```

### Release Process

Follow these steps to create a new release:

#### 1. Make and Test Changes

```bash
# Make your changes to src/
# Run checks
npm run check

# Build
npm run build

# Commit source and dist/
git add .
git commit -m "Add new feature"
git push origin main
```

#### 2. Create Version Tag

```bash
# Create annotated tag (use semantic versioning)
git tag -a v1.0.0 -m "Release v1.0.0: Initial release"

# Push tag to trigger release workflow
git push origin v1.0.0
```

#### 3. Automated Release

GitHub Actions automatically:
- ✓ Verifies `dist/` is committed
- ✓ Verifies `dist/` is up-to-date with source
- ✓ Creates GitHub Release with auto-generated notes
- ✓ Updates major version tag (e.g., `v1` → `v1.0.0`)

#### 4. Version References

Users can reference the action:
- **Recommended:** `predictr-io/aws-sns-create-topic@v1` (floating major version, gets updates)
- **Pinned:** `predictr-io/aws-sns-create-topic@v1.0.0` (specific version, never changes)

### Troubleshooting

**Release workflow fails with "dist/ is out of date":**
```bash
npm run build
git add dist/
git commit -m "Update dist/ for release"
git tag -f v1.0.0
git push -f origin v1.0.0
```

**ESLint errors:**
```bash
npm run lint
# Fix issues, then:
npm run check
```

**TypeScript errors:**
```bash
npm run type-check
```

## License

MIT

## Contributing

Contributions welcome! Please submit a Pull Request.
