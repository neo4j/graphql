/*
 * Copyright (c) "Neo4j"
 * Neo4j Sweden AB [http://neo4j.com]
 */

import type { ResolveTree } from "graphql-parse-resolve-info";
import type { ConcreteEntityAdapter } from "../../../../schema-model/entity/model-adapters/ConcreteEntityAdapter";
import { GroupByField } from "../../ast/fields/group-by/GroupByField";

export class GroupByFactory {
    public createGroupByField({
        resolveTree,
        entity,
    }: {
        resolveTree: ResolveTree;
        entity: ConcreteEntityAdapter;
    }): GroupByField {
        const fields: Record<string, boolean> = (resolveTree.args.fields as Record<string, boolean>) ?? {};
        const groupByAttributes = Object.entries(fields)
            .filter(([_, groupBy]) => groupBy)
            .map(([fieldName]) => {
                const attribute = entity.groupByFields.find((groupByField) => groupByField.name === fieldName);
                if (!attribute) {
                    throw new Error(`Cannot group by field ${fieldName} in ${entity.name}`);
                }
                return attribute;
            });
        return new GroupByField({
            alias: "groupBy", // Top level should be groupBy, as the alias is handled by GraphQL
            by: groupByAttributes,
        });
    }
}
