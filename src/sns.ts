import {
  SNSClient,
  CreateTopicCommand,
  CreateTopicCommandInput,
  SetTopicAttributesCommand,
  ListTopicsCommand,
  ListTopicsCommandOutput,
  Tag
} from '@aws-sdk/client-sns';
import * as core from '@actions/core';

export interface TopicConfig {
  topicName: string;
  topicType: 'standard' | 'fifo';
  skipIfExists: boolean;
  displayName?: string;
  contentBasedDeduplication?: boolean;
  tags?: string; // JSON string
  kmsMasterKeyId?: string;
}

export interface TopicResult {
  success: boolean;
  topicArn?: string;
  created?: boolean;
  error?: string;
}

/**
 * Parse tags from JSON string to SNS Tag format
 */
export function parseTags(tagsJson: string): Tag[] {
  try {
    const parsed = JSON.parse(tagsJson);
    const tags: Tag[] = [];

    for (const [key, value] of Object.entries(parsed)) {
      tags.push({
        Key: key,
        Value: String(value)
      });
    }

    return tags;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to parse tags: ${errorMessage}`);
  }
}

/**
 * Validate topic name
 */
export function validateTopicName(topicName: string, topicType: 'standard' | 'fifo'): void {
  // Topic name must not be empty
  if (!topicName || topicName.trim().length === 0) {
    throw new Error('Topic name cannot be empty');
  }

  // Topic name can be up to 256 characters
  if (topicName.length > 256) {
    throw new Error(`Topic name exceeds maximum length of 256 characters (got ${topicName.length})`);
  }

  // Valid characters: alphanumeric, hyphens, underscores (and periods for .fifo)
  const validPattern = /^[a-zA-Z0-9_.-]+$/;
  if (!validPattern.test(topicName)) {
    throw new Error(
      `Topic name "${topicName}" contains invalid characters. Only alphanumeric characters, hyphens, underscores, and periods are allowed.`
    );
  }

  // FIFO topic names must end with .fifo
  if (topicType === 'fifo' && !topicName.endsWith('.fifo')) {
    throw new Error(
      `FIFO topic name must end with .fifo suffix (got "${topicName}"). ` +
      `Did you mean "${topicName}.fifo"?`
    );
  }

  if (topicType === 'standard' && topicName.endsWith('.fifo')) {
    throw new Error(
      `Standard topic name must not end with .fifo suffix (got "${topicName}"). ` +
      `Either remove the .fifo suffix or set topic-type to "fifo".`
    );
  }

  // FIFO topics: the .fifo suffix counts toward the 256-character limit
  if (topicType === 'fifo' && topicName.length < 6) {
    throw new Error(
      `FIFO topic name "${topicName}" is too short. Must be at least 6 characters (including .fifo suffix).`
    );
  }
}

/**
 * Validate FIFO-specific configuration
 */
export function validateFifoConfiguration(config: TopicConfig): void {
  const isFifo = config.topicType === 'fifo';

  // FIFO-only parameters should not be used with standard topics
  if (!isFifo) {
    if (config.contentBasedDeduplication === true) {
      throw new Error(
        'content-based-deduplication can only be used with FIFO topics. ' +
        'Set topic-type to "fifo" or remove this parameter.'
      );
    }
  }
}

/**
 * Check if topic already exists by name
 */
export async function checkTopicExists(
  client: SNSClient,
  topicName: string
): Promise<{ exists: boolean; topicArn?: string }> {
  try {
    // List all topics and search for the topic name
    let nextToken: string | undefined = undefined;

    do {
      const command = new ListTopicsCommand({ NextToken: nextToken });
      const response: ListTopicsCommandOutput = await client.send(command);

      if (response.Topics) {
        for (const topic of response.Topics) {
          if (topic.TopicArn) {
            // Extract topic name from ARN (format: arn:aws:sns:region:account:topic-name)
            const arnParts = topic.TopicArn.split(':');
            const existingTopicName = arnParts[arnParts.length - 1];

            if (existingTopicName === topicName) {
              return { exists: true, topicArn: topic.TopicArn };
            }
          }
        }
      }

      nextToken = response.NextToken;
    } while (nextToken);

    return { exists: false };
  } catch (error) {
    core.warning(`Failed to check if topic exists: ${error instanceof Error ? error.message : String(error)}`);
    return { exists: false };
  }
}

/**
 * Set topic attributes after creation
 */
export async function setTopicAttributes(
  client: SNSClient,
  topicArn: string,
  config: TopicConfig
): Promise<void> {
  try {
    // Set display name if provided
    if (config.displayName) {
      const command = new SetTopicAttributesCommand({
        TopicArn: topicArn,
        AttributeName: 'DisplayName',
        AttributeValue: config.displayName
      });
      await client.send(command);
      core.info(`Display name set: ${config.displayName}`);
    }

    // Set KMS master key if provided
    if (config.kmsMasterKeyId) {
      const command = new SetTopicAttributesCommand({
        TopicArn: topicArn,
        AttributeName: 'KmsMasterKeyId',
        AttributeValue: config.kmsMasterKeyId
      });
      await client.send(command);
      core.info(`KMS encryption enabled with key: ${config.kmsMasterKeyId}`);
    }

    // Set content-based deduplication for FIFO topics
    if (config.topicType === 'fifo' && config.contentBasedDeduplication !== undefined) {
      const command = new SetTopicAttributesCommand({
        TopicArn: topicArn,
        AttributeName: 'ContentBasedDeduplication',
        AttributeValue: String(config.contentBasedDeduplication)
      });
      await client.send(command);
      core.info(`Content-based deduplication: ${config.contentBasedDeduplication}`);
    }
  } catch (error) {
    core.warning(`Failed to set some topic attributes: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Create an SNS topic
 */
export async function createTopic(
  client: SNSClient,
  config: TopicConfig
): Promise<TopicResult> {
  try {
    // Validate inputs
    validateTopicName(config.topicName, config.topicType);
    validateFifoConfiguration(config);

    core.info(`Topic name: ${config.topicName}`);
    core.info(`Topic type: ${config.topicType}`);

    // Check if topic already exists
    const existsCheck = await checkTopicExists(client, config.topicName);

    if (existsCheck.exists) {
      if (config.skipIfExists) {
        core.info(`✓ Topic already exists: ${existsCheck.topicArn}`);
        core.info('Skip-if-exists is enabled, treating as success');

        return {
          success: true,
          topicArn: existsCheck.topicArn,
          created: false
        };
      } else {
        throw new Error(`Topic "${config.topicName}" already exists. Set skip-if-exists=true to succeed when topic exists.`);
      }
    }

    core.info('Creating new topic...');

    // Build command input
    const input: CreateTopicCommandInput = {
      Name: config.topicName
    };

    // Add FIFO configuration
    if (config.topicType === 'fifo') {
      input.Attributes = {
        FifoTopic: 'true'
      };
    }

    // Add tags if provided
    if (config.tags) {
      input.Tags = parseTags(config.tags);
      core.info(`Tags: ${input.Tags.length} tag(s)`);
    }

    // Create topic
    const command = new CreateTopicCommand(input);
    const response = await client.send(command);

    if (!response.TopicArn) {
      throw new Error('Topic creation returned no topic ARN');
    }

    core.info('✓ Topic created successfully');
    core.info(`Topic ARN: ${response.TopicArn}`);

    // Set additional attributes
    await setTopicAttributes(client, response.TopicArn, config);

    return {
      success: true,
      topicArn: response.TopicArn,
      created: true
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    core.error(`Failed to create topic: ${errorMessage}`);
    return {
      success: false,
      error: errorMessage
    };
  }
}
